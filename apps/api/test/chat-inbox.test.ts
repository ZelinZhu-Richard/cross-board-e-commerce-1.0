import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { ConversationDetail, ConversationRow, MessageHit, MessagePage, MessageView, NotificationView } from '@zelo/shared';
import { collect, startTestApp, until, type TestApp, type TestUser } from './harness.js';

let t: TestApp;
let buyer: TestUser;
let supplier: TestUser;
let stranger: TestUser;
let n = 0;
const cid = () => `inbox-${String(++n).padStart(6, '0')}`;
const open = async (b = buyer, s = supplier) => ((await b.post('/conversations', { supplierOrgId: s.me.org!.id, clientId: cid() }).expect(201)).body as ConversationDetail).id;
const say = async (u: TestUser, id: string, text: string, more: object = {}) => (await u.post(`/conversations/${id}/messages`, { clientId: cid(), text, ...more }).expect(201)).body as MessageView;
const rows = async (u: TestUser, archived = false) => (await u.get(`/conversations?archived=${archived}`)).body as ConversationRow[];
const has = async (u: TestUser, id: string, archived = false) => (await rows(u, archived)).some((r) => r.id === id);
/** A pair of companies of their own, so that tests do not see each other's chats. */
const pair = async () => { const [b, s] = [await t.user('BUYER'), await t.user('SUPPLIER')]; return { b, s, id: await open(b, s) }; };

beforeAll(async () => {
  t = await startTestApp();
  [buyer, supplier, stranger] = [await t.user('BUYER'), await t.user('SUPPLIER'), await t.user('BUYER')];
});
afterAll(() => t?.close());

describe('archiving', () => {
  it('is for one company only, and what the other one writes brings the chat back', async () => {
    const { b, s, id } = await pair();
    await say(b, id, 'Hello there');
    const detail = (await b.patch(`/conversations/${id}`, { archived: true }).expect(200)).body as ConversationDetail;
    expect(detail.archived).toBe(true);
    expect([await has(b, id), await has(b, id, true), await has(s, id), await has(s, id, true)]).toEqual([false, true, true, false]);
    expect((await rows(s))[0]).toMatchObject({ archived: false, unread: 1 });

    // Writing from the archive reaches the other side and leaves the writer's own archive alone.
    await say(b, id, 'One more thing');
    expect([await has(b, id), (await rows(s))[0]!.unread]).toEqual([false, 2]);
    await say(s, id, '好的，稍等');
    expect((await rows(b)).find((r) => r.id === id)).toMatchObject({ archived: false, unread: 1 });
    expect((await b.get('/auth/me')).body.unread.messages).toBe(1);
  });

  it('counts what is unread in the archive there, and not in the menu', async () => {
    const { b, s, id } = await pair();
    await say(s, id, '你好');
    await b.patch(`/conversations/${id}`, { archived: true }).expect(200);
    expect((await rows(b, true))[0]).toMatchObject({ id, unread: 1 });
    expect((await b.get('/auth/me')).body.unread.messages).toBe(0);
  });

  it('is not undone by a line the system writes', async () => {
    const { b, id } = await pair();
    await b.patch(`/conversations/${id}`, { archived: true }).expect(200);
    const { ChatService } = await import('../src/chat/chat.service.js');
    await t.app.get(ChatService).postSystem(id, 'x:1', 'MEMBER_JOINED', { name: 'Li' });
    expect(await has(b, id)).toBe(false);
  });

  it('does not split the history: starting again opens the same chat', async () => {
    const { b, s, id } = await pair();
    for (const who of [b, s]) await who.patch(`/conversations/${id}`, { archived: true }).expect(200);
    expect(await open(b, s)).toBe(id);
    expect([await has(b, id), await has(s, id)]).toEqual([true, false]);
  });

  it('tells only the company that archived', async () => {
    const { b, s, id } = await pair();
    const [mine, theirs] = [await b.socket(), await s.socket()];
    const [a, z] = [collect(mine, 'conversation:changed'), collect(theirs, 'conversation:changed')];
    await b.patch(`/conversations/${id}`, { archived: true }).expect(200);
    await until(() => a.length);
    await b.patch(`/conversations/${id}`, { subject: 'Autumn totes' }).expect(200);
    await until(() => a.length === 2);
    await until(() => z.length);
    expect(z).toHaveLength(1);
    mine.disconnect(); theirs.disconnect();
  });

  it('keeps chats archived before the change put away for both', async () => {
    const { b, s, id } = await pair();
    await t.prisma.$executeRaw`UPDATE "Conversation" SET "archivedAt" = now() WHERE id = ${id}`;
    const sql = readFileSync(path.join(import.meta.dirname, '../prisma/migrations/20261225100000_archive_per_company/migration.sql'), 'utf8');
    await t.prisma.$executeRawUnsafe(sql.slice(sql.indexOf('UPDATE')));
    expect([await has(b, id), await has(s, id), await has(b, id, true), await has(s, id, true)]).toEqual([false, false, true, true]);
  });
});

describe('the read mark when sending', () => {
  const mark = async (u: TestUser, id: string) => ((await u.get(`/conversations/${id}`)).body as ConversationDetail).participants.find((p) => p.userId === u.me.id)!.lastReadSeq;
  const bell = async (u: TestUser) => ((await u.get('/notifications')).body as NotificationView[]).filter((x) => x.type === 'NEW_MESSAGE' && !x.read).length;

  it('stops before a message the sender had not seen', async () => {
    const { b, s, id } = await pair();
    const first = await say(b, id, 'Hello there');
    const unseen = await say(s, id, '最低起订量改为3000件');
    await until(async () => (await bell(b)) === 1);
    const watcher = await s.socket();
    const reads = collect(watcher, 'conversation:read');
    await say(b, id, 'We take 1,000 pieces', { seenSeq: first.seq });
    expect(await mark(b, id)).toBe(first.seq);
    expect((await rows(b))[0]!.unread).toBe(1);
    expect(await bell(b)).toBe(1);
    // Without the number the server cannot know, so it does not claim that it was read.
    await say(b, id, 'Is that fine?');
    expect(await mark(b, id)).toBe(first.seq);

    const last = await say(b, id, 'Sorry, now I see it', { seenSeq: unseen.seq });
    expect(await mark(b, id)).toBe(last.seq);
    expect([(await rows(b))[0]!.unread, await bell(b)]).toEqual([0, 0]);
    await until(() => reads.some((r) => r.seq === last.seq));
    expect(reads.filter((r) => r.userId === b.me.id).map((r) => r.seq)).toEqual([first.seq, first.seq, last.seq]);
    watcher.disconnect();
  });

  it('moves along as before when nothing is unread, and never past the end', async () => {
    const { b, s, id } = await pair();
    const one = await say(b, id, 'Hello there', { seenSeq: 9999 });
    expect(await mark(b, id)).toBe(one.seq);
    const two = await say(s, id, '你好', { seenSeq: one.seq });
    expect(await mark(s, id)).toBe(two.seq);
  });
});

describe('messages by id', () => {
  it('gives those of this chat in order, in the shape of a page', async () => {
    const { b, s, id } = await pair();
    const sent = [];
    for (const text of ['one more', 'two more', 'three more']) sent.push(await say(b, id, text));
    const elsewhere = await say(buyer, await open(), 'Not for them');
    const res = await s.get(`/conversations/${id}/messages?ids=${[sent[2]!.id, sent[0]!.id, elsewhere.id, sent[0]!.id].join(',')}`).expect(200);
    const page = res.body as MessagePage;
    expect(page.items.map((m) => m.text)).toEqual(['one more', 'three more']);
    expect(page).toMatchObject({ hasMoreBefore: false, lastSeq: sent[2]!.seq });
    expect(Object.keys(page.items[0]!).sort()).toEqual(Object.keys(sent[0]!).sort());
    expect((await stranger.get(`/conversations/${id}/messages?ids=${sent[0]!.id}`)).status).toBe(404);
    const many = (count: number) => Array.from({ length: count }, (_, i) => `id${i}`).join(',');
    expect((await b.get(`/conversations/${id}/messages?ids=${many(100)}`)).body.items).toEqual([]);
    for (const q of [`ids=${many(101)}`, 'ids=', 'ids=a%00b', `ids=${sent[0]!.id}&after=1`]) expect((await b.get(`/conversations/${id}/messages?${q}`)).status, q).toBe(400);
  });
});

describe('quoted replies', () => {
  it('carry the quoted words in each language, corrections included', async () => {
    const { b, s, id } = await pair();
    const asked = await say(s, id, '请问需要什么颜色？');
    const words = async () => ((await b.get(`/conversations/${id}/messages?ids=${asked.id}`)).body as MessagePage).items[0]!.translations.en;
    await until(async () => (await words())?.status === 'DONE');
    const reply = await say(b, id, 'Navy please', { replyToId: asked.id });
    expect(reply.replyTo).toMatchObject({ excerpt: '请问需要什么颜色？', translations: { en: '[translated] 请问需要什么颜色？' } });
    await b.put(`/messages/${asked.id}/translation`, { locale: 'en', text: 'Which colour do you need?' }).expect(200);
    expect(((await b.get(`/conversations/${id}/messages?ids=${reply.id}`)).body as MessagePage).items[0]!.replyTo!.translations).toEqual({ en: 'Which colour do you need?' });
  });
});

describe('searching', () => {
  it('takes % and _ as they are typed', async () => {
    const { b, id } = await pair();
    await b.patch(`/conversations/${id}`, { subject: 'Totes 50% off' }).expect(200);
    for (const text of ['Style AB_12 please', 'Style AXY12 please', 'A discount of 5% please', 'Path C:\\new']) await say(b, id, text);
    const find = async (q: string) => ((await b.get(`/messages/search?q=${encodeURIComponent(q)}`)).body as MessageHit[]).map((m) => m.text).sort();
    expect(await find('%')).toEqual(['A discount of 5% please']);
    expect(await find('_')).toEqual(['Style AB_12 please']);
    expect(await find('A__12')).toEqual([]);
    expect(await find('ab_12')).toEqual(['Style AB_12 please']);
    expect(await find('C:\\n')).toEqual(['Path C:\\new']);
    const inbox = async (q: string) => ((await b.get(`/conversations?q=${encodeURIComponent(q)}`)).body as ConversationRow[]).length;
    expect([await inbox('%'), await inbox('_'), await inbox('50% o')]).toEqual([1, 0, 1]);
  });
});
