import { io } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ConversationDetail } from '@zelo/shared';
import { RealtimeService } from '../src/realtime/realtime.service.js';
import { collect, startTestApp, until, type TestApp, type TestUser } from './harness.js';

/** One account must not be able to flood the other company or tie up the server through its live connection. */
let t: TestApp;
let buyer: TestUser;
let supplier: TestUser;
let id: string;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

beforeAll(async () => {
  t = await startTestApp();
  [buyer, supplier] = [await t.user('BUYER'), await t.user('SUPPLIER')];
  id = ((await buyer.post('/conversations', { supplierOrgId: supplier.me.org!.id, clientId: 'limits-000001', text: 'Hello' }).expect(201)).body as ConversationDetail).id;
});
afterAll(() => t?.close());

describe('typing notices', () => {
  it('pass on at most a few a second, and always the last "stopped"', async () => {
    const [mine, theirs] = [await buyer.socket(), await supplier.socket()];
    const seen = collect(theirs, 'conversation:typing');
    for (let i = 0; i < 500; i++) mine.emit('conversation:typing', { conversationId: id, typing: true });
    mine.emit('conversation:typing', { conversationId: id, typing: false });
    await until(() => seen.find((e) => !e.typing));
    await pause(200);
    expect(seen.length).toBeLessThanOrEqual(5);
    expect(seen.at(-1)!.typing).toBe(false);
    // A second later it works as before.
    await pause(1000);
    const before = seen.length;
    mine.emit('conversation:typing', { conversationId: id, typing: true });
    await until(() => seen.length === before + 1 && seen.at(-1)!.typing);
    mine.disconnect();
    theirs.disconnect();
  });

  it('look a refused conversation up once', async () => {
    const stranger = await t.user('BUYER');
    const s = await stranger.socket();
    let lookups = 0;
    const find = t.prisma.conversation.findFirst;
    (t.prisma.conversation as { findFirst: unknown }).findFirst = (...args: unknown[]) => { lookups++; return (find as (...a: unknown[]) => unknown).apply(t.prisma.conversation, args); };
    try {
      for (let round = 0; round < 3; round++) {
        for (let i = 0; i < 20; i++) s.emit('conversation:typing', { conversationId: id, typing: true });
        await pause(1050);
      }
    } finally { (t.prisma.conversation as { findFirst: unknown }).findFirst = find; }
    expect(lookups).toBe(1);
    s.disconnect();
  });
});

describe('connections', () => {
  it('stop at twenty for one person, also when they open at once', async () => {
    const many = await t.user('BUYER');
    const tickets = await Promise.all(Array.from({ length: 30 }, async () => (await many.post('/realtime/ticket')).body.ticket as string));
    const open = tickets.map((ticket) => io(t.url, { transports: ['websocket'], forceNew: true, reconnection: false, auth: { ticket } }));
    try {
      const live = () => open.filter((s) => s.connected).length;
      await pause(1500);
      expect(live()).toBe(20);
      expect(await t.app.get(RealtimeService).connections(many.me.id)).toBe(20);
      await expect(many.socket()).rejects.toThrow('TOO_MANY');
      // Closing one makes room again, and nobody else is affected.
      open.find((s) => s.connected)!.disconnect();
      await until(async () => (await t.app.get(RealtimeService).connections(many.me.id)) === 19);
      (await many.socket()).disconnect();
      (await buyer.socket()).disconnect();
    } finally { for (const s of open) s.disconnect(); }
  });

  it('hand out a limited number of tickets a minute', async () => {
    const eager = await t.user('BUYER');
    const all = await Promise.all(Array.from({ length: 125 }, () => eager.post('/realtime/ticket')));
    expect(all.filter((r) => r.status === 429).length).toBeGreaterThan(0);
    expect(all.filter((r) => r.status === 201).length).toBeLessThanOrEqual(120);
  });
});
