import { getQueueToken } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConversationDetail, MessagePage, MessageView } from '@zelo/shared';
import { AiService } from '../src/ai/ai.service.js';
import { MessageTranslator, TRANSLATE_QUEUE } from '../src/chat/message-translator.js';
import { every } from '../src/core/every.js';
import { RedisService } from '../src/core/redis.js';
import { DealTranslator } from '../src/deals/deal-translator.js';
import { OrderTranslator } from '../src/orders/order-translator.js';
import { startTestApp, until, type TestApp, type TestUser } from './harness.js';

/** Budget of half a dollar: 50,000 micros for one company, 150,000 kept for translating new messages. */
let t: TestApp;
let redis: RedisService;
let n = 0;
const cid = () => `share-${String(++n).padStart(6, '0')}`;
const spend = (...pot: string[]) => redis.key('ai-spend', new Date().toISOString().slice(0, 10), ...pot);
const clear = async (pattern: string) => { const keys = await redis.client.keys(redis.key(pattern)); if (keys.length) await redis.client.del(...keys); };
const pair = async () => {
  const [b, s] = [await t.user('BUYER'), await t.user('SUPPLIER')];
  const { id } = (await b.post('/conversations', { supplierOrgId: s.me.org!.id, clientId: cid() }).expect(201)).body as ConversationDetail;
  return { b, s, id };
};
const say = async (u: TestUser, id: string, text: string) => (await u.post(`/conversations/${id}/messages`, { clientId: cid(), text }).expect(201)).body as MessageView;
const settled = (messageId: string, locale: 'en' | 'zh' = 'zh') => until(async () => { const r = await t.prisma.messageTranslation.findUnique({ where: { messageId_locale: { messageId, locale } } }); return r && r.status !== 'PENDING' ? r : null; });
const summary = { summary: 'They are talking.', agreed: [], open: [], mismatches: [] };
const summarize = (u: TestUser, id: string) => { t.ai.next('assist_summarize', summary); return u.post(`/conversations/${id}/assist`, { task: 'SUMMARIZE', locale: 'en' }); };

beforeAll(async () => { t = await startTestApp({ AI_DAILY_BUDGET_USD: '0.5' }); redis = t.app.get(RedisService); });
afterAll(() => t?.close());
beforeEach(async () => { vi.restoreAllMocks(); await clear('ai-spend*'); await clear('limit:*'); });

describe('the daily AI budget', () => {
  it('has a share for each company, so one cannot use it up for the others', async () => {
    const [one, other] = [await pair(), await pair()];
    const real = t.ai.structured.bind(t.ai);
    vi.spyOn(t.ai, 'structured').mockImplementation(async (req) => { const r = await real(req); return { ...r, usage: { ...r.usage, costMicros: 6000 } }; });
    const sent = [];
    for (let i = 0; i < 14; i++) sent.push(await say(one.b, one.id, `Message number ${i} for you`));
    const states = [];
    for (const m of sent) states.push((await settled(m.id)).status);
    expect(states.filter((x) => x === 'DONE').length).toBeGreaterThan(5);
    expect(states).toContain('UNAVAILABLE');
    expect(Number(await redis.client.get(spend('of', one.b.me.org!.id)))).toBeLessThanOrEqual(50_000);

    const refused = await summarize(one.b, one.id);
    expect([refused.status, refused.body.code]).toEqual([429, 'AI_COMPANY_LIMIT']);
    expect((await settled((await say(other.b, other.id, 'Hello from somebody else')).id)).status).toBe('DONE');
    // The other company in the same chat still has its own.
    expect((await settled((await say(one.s, one.id, '你好，收到')).id, 'en')).status).toBe('DONE');
  });

  it('keeps a part for new messages when everything else has used up the rest', async () => {
    const { b, id } = await pair();
    await redis.client.set(spend(), 345_000);
    const refused = await summarize(b, id);
    expect([refused.status, refused.body.code]).toEqual([503, 'AI_BUDGET_REACHED']);
    expect((await settled((await say(b, id, 'Still translated, please')).id)).status).toBe('DONE');
    // The same holds inside one company's share: its own pictures cannot silence it.
    await redis.client.set(spend(), 0); await redis.client.set(spend('of', b.me.org!.id), 34_000);
    expect((await summarize(b, id)).body.code).toBe('AI_COMPANY_LIMIT');
    expect((await settled((await say(b, id, 'And this one as well')).id)).status).toBe('DONE');
  });

  it('gives companies of the first day one part together', async () => {
    const { b, id } = await pair();
    await redis.client.set(spend('newcomers'), 249_000);
    expect((await settled((await say(b, id, 'We are new here')).id)).status).toBe('UNAVAILABLE');
    await t.prisma.organization.update({ where: { id: b.me.org!.id }, data: { createdAt: new Date(Date.now() - 2 * 86_400_000) } });
    expect((await settled((await say(b, id, 'We are known here')).id)).status).toBe('DONE');
  });

  it('lets a company draw its first picture even when its share is smaller than one', async () => {
    const { b } = await pair();
    const draw = () => t.app.get(AiService).image({ prompt: 'a tote', references: [], actor: { userId: b.me.id, orgId: b.me.org!.id } });
    await draw();
    await expect(draw()).rejects.toMatchObject({ code: 'AI_COMPANY_LIMIT' });
  });

  it('charges a new try to the person who asks for it', async () => {
    const { b, s, id } = await pair();
    const m = await say(b, id, 'AI-DOWN Where are the samples?');
    expect((await settled(m.id)).status).toBe('FAILED');
    const before = await t.prisma.aiUsage.count({ where: { orgId: b.me.org!.id } });
    await s.post(`/messages/${m.id}/translate`, { locale: 'zh' }).expect(201);
    await settled(m.id);
    await until(async () => (await t.prisma.aiUsage.count({ where: { orgId: s.me.org!.id, userId: s.me.id } })) > 0);
    expect(await t.prisma.aiUsage.count({ where: { orgId: b.me.org!.id } })).toBe(before);
  }, 20_000);
});

describe('scrolling back after a change of language', () => {
  it('waits for its turn instead of failing, and leaves new messages their room', async () => {
    const { b, s, id } = await pair();
    await t.prisma.message.createMany({ data: Array.from({ length: 150 }, (_, i) => ({ conversationId: id, seq: i + 1, clientId: `old-${i}`, senderId: b.me.id, senderOrgId: b.me.org!.id, text: `Old message ${i}`, locale: 'en', createdAt: new Date(Date.now() - 86_400_000) })) });
    await t.prisma.conversation.update({ where: { id }, data: { lastSeq: 150 } });
    for (const q of ['', '?before=101', '?before=51']) await s.get(`/conversations/${id}/messages${q}`).expect(200);
    const count = (status: 'DONE' | 'PENDING' | 'FAILED') => t.prisma.messageTranslation.count({ where: { status, message: { conversationId: id } } });
    const queue = t.app.get<Queue>(getQueueToken(TRANSLATE_QUEUE));
    await until(async () => (await count('DONE')) >= 60 && (await queue.getDelayedCount()) >= 85);
    // The writer of the old messages did not pay for them, so what they write now is translated at once.
    expect((await settled((await say(b, id, 'And something new')).id)).status).toBe('DONE');
    expect(await count('FAILED')).toBe(0);
    // Sweeping meanwhile adds nothing: those jobs are only waiting.
    const waiting = await queue.getDelayedCount();
    await t.prisma.$executeRaw`UPDATE "MessageTranslation" SET "updatedAt" = now() - interval '5 minutes' WHERE status = 'PENDING'`;
    await t.app.get(MessageTranslator).sweep();
    expect((await queue.getDelayedCount()) + (await queue.getWaitingCount()) + (await queue.getPrioritizedCount()) + (await queue.getActiveCount())).toBeLessThanOrEqual(waiting);

    // Later minutes.
    await until(async () => { await clear('limit:*'); await queue.promoteJobs(); return (await count('DONE')) === 151; }, 15_000);
    expect([await count('FAILED'), await count('PENDING')]).toEqual([0, 0]);
    expect(await t.prisma.aiUsage.count({ where: { orgId: s.me.org!.id, feature: 'translate' } })).toBe(150);
  }, 40_000);
});

describe('a translation whose job was lost', () => {
  const lost = async (b: TestUser, id: string, text: string, age: number) => {
    const at = new Date(Date.now() - age * 1000);
    const { lastSeq } = await t.prisma.conversation.update({ where: { id }, data: { lastSeq: { increment: 1 } } });
    const m = await t.prisma.message.create({ data: { conversationId: id, seq: lastSeq, clientId: cid(), senderId: b.me.id, senderOrgId: b.me.org!.id, text, locale: 'en', createdAt: at, translations: { create: { locale: 'zh', status: 'PENDING', createdAt: at } } } });
    await t.prisma.$executeRaw`UPDATE "MessageTranslation" SET "updatedAt" = ${at.toISOString()}::timestamp WHERE "messageId" = ${m.id}`;
    return m;
  };
  it('is found by the sweep, or at once by whoever asks', async () => {
    const { b, s, id } = await pair();
    const [old, fresh] = [await lost(b, id, 'Lost a while ago', 180), await lost(b, id, 'Lost just now', 30)];
    await t.app.get(MessageTranslator).sweep();
    expect((await settled(old.id)).status).toBe('DONE');
    expect((await t.prisma.messageTranslation.findFirstOrThrow({ where: { messageId: fresh.id } })).status).toBe('PENDING');
    await s.post(`/messages/${fresh.id}/translate`, { locale: 'zh' }).expect(201);
    expect((await settled(fresh.id)).status).toBe('DONE');
  });

  it('is looked for on a timer that never runs twice at once and can be stopped', async () => {
    let [running, most, runs] = [0, 0, 0];
    const stop = every(5, async () => { runs++; most = Math.max(most, ++running); await new Promise((r) => setTimeout(r, 20)); running--; });
    await until(() => runs >= 3);
    stop();
    const seen = runs;
    await new Promise((r) => setTimeout(r, 60));
    expect([most, runs]).toEqual([1, seen]);
  });

  it('is also found for details sheets and order notes, and not tried for ever', async () => {
    const { b, s, id } = await pair();
    const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000);
    const sheet = (version: number, minutes: number) => t.prisma.specRevision.create({ data: { conversationId: id, version, fields: { product: 'Canvas tote with zipper' }, locale: 'en', createdById: b.me.id, createdAt: ago(minutes) } });
    const [recent, tired] = [await sheet(1, 5), await sheet(2, 30)];
    const order = (minutes: number) => t.prisma.order.create({ data: { number: `O-${cid()}`, kind: 'WHOLESALE', status: 'IN_PROGRESS', buyerOrgId: b.me.org!.id, supplierOrgId: s.me.org!.id, placedById: b.me.id, currency: 'USD', subtotal: 1, total: 1, events: { create: { stage: 'PRODUCTION', note: '面料已到厂', noteLocale: 'zh', noteOrgId: s.me.org!.id, actorId: s.me.id, createdAt: ago(minutes) } } }, include: { events: true } });
    const [late, older] = [await order(5), await order(30)];
    await t.app.get(DealTranslator).sweep(720_000, 120_000);
    await t.app.get(OrderTranslator).sweep(720_000, 120_000);
    await until(async () => JSON.stringify((await t.prisma.specRevision.findUniqueOrThrow({ where: { id: recent.id } })).translations).includes('[translated]'));
    await until(async () => JSON.stringify((await t.prisma.orderEvent.findUniqueOrThrow({ where: { id: late.events[0]!.id } })).noteTranslations).includes('[translated]'));
    expect((await t.prisma.specRevision.findUniqueOrThrow({ where: { id: tired.id } })).translations).toEqual({});
    expect((await t.prisma.orderEvent.findUniqueOrThrow({ where: { id: older.events[0]!.id } })).noteTranslations).toEqual({});
  });
});

describe('the language of a message', () => {
  it('is known when it is written in capitals or mixes in English names', async () => {
    const { b, s, id } = await pair();
    const loud = await say(b, id, 'PLEASE SEND 500 SAMPLES BY FRIDAY');
    expect(loud).toMatchObject({ locale: 'en', figures: [{ key: 'number:500' }, { key: 'date:W5' }] });
    expect((await settled(loud.id)).status).toBe('DONE');
    const mixed = await say(s, id, '我要这个tote bag with zipper and leather handle');
    expect((await settled(mixed.id, 'en')).status).toBe('DONE');
  });

  it('does not have to be known for a reader to ask for a translation', async () => {
    const { b, s, id } = await pair();
    const codes = await say(b, id, 'KXT BLK 40 PCS');
    expect(codes).toMatchObject({ locale: null, translations: {} });
    expect((await s.post(`/messages/${codes.id}/translate`, { locale: 'zh' }).expect(201)).body.locale).toBe('zh');
    expect((await settled(codes.id)).status).toBe('DONE');
    const page = (await s.get(`/conversations/${id}/messages?ids=${codes.id}`)).body as MessagePage;
    expect(page.items[0]!.translations.zh!.text).toContain('KXT BLK');
    const plain = await say(b, id, 'Plain English words');
    expect((await s.post(`/messages/${plain.id}/translate`, { locale: 'en' })).status).toBe(400);
  });
});
