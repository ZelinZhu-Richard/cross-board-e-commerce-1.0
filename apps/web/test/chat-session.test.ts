import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MessageView, SendMessageInput, TranslationView } from '@zelo/shared';
import { ChatSession, keys } from '../src/components/chat/chat-session';
import { api, readResponse } from '../src/lib/api';
import { fakeDisk } from './fake-disk';

const tr = (status: TranslationView['status'], text: string | null = null): TranslationView => ({ locale: 'zh', status, text, machineText: text, correctedBy: null, correctedByOrgId: null, figures: [], issues: null });
const msg = (seq: number, over: Partial<MessageView> = {}): MessageView => ({ id: `m${seq}`, conversationId: 'c', seq, clientId: `k${seq}`, kind: 'TEXT', sender: null, senderOrgId: null, text: `t${seq}`, locale: 'en', figures: [], translations: {}, files: [], card: null, system: null, replyTo: null, createdAt: '2026-01-01T00:00:00Z', ...over });

let saved: MessageView[];
let asked: string[];
/** Holds back answers whose address contains this, until `release`. The answer is what was true when it was asked. */
let hold: { match: string; release: () => void; until: Promise<void> } | null;
const holding = (match: string) => { let release = () => {}; const until = new Promise<void>((r) => { release = r; }); hold = { match, release, until }; return () => { hold = null; release(); }; };

beforeEach(() => {
  saved = []; asked = []; hold = null;
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const u = new URL(url, 'http://x');
    asked.push(`${init.method} ${u.search}`);
    let answer: unknown;
    if (init.method === 'POST') {
      const input = JSON.parse(String(init.body)) as SendMessageInput;
      let m = saved.find((x) => x.clientId === input.clientId);
      if (!m) saved.push((m = msg(saved.length + 1, { clientId: input.clientId, text: input.text ?? null })));
      answer = m;
    } else {
      const n = (k: string) => (u.searchParams.has(k) ? Number(u.searchParams.get(k)) : undefined);
      const [after, before, limit, ids] = [n('after'), n('before'), n('limit') ?? 50, u.searchParams.get('ids')?.split(',')];
      const items = ids ? saved.filter((m) => ids.includes(m.id)) : after !== undefined ? saved.filter((m) => m.seq > after).slice(0, limit) : saved.filter((m) => m.seq < (before ?? Infinity)).slice(-limit);
      answer = { items, hasMoreBefore: (items[0]?.seq ?? 1) > 1, lastSeq: saved.length };
    }
    const body = JSON.stringify(answer);
    if (hold && `${init.method} ${u.search}`.includes(hold.match)) await hold.until;
    return new Response(body);
  });
});
afterEach(() => { vi.unstubAllGlobals(); });

function open() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const s = new ChatSession(client, 'u');
  const stop = new QueryObserver(client, { queryKey: keys.thread('c'), queryFn: ({ signal }) => s.load('c', signal), staleTime: 0 }).subscribe(() => undefined);
  const texts = () => s.held('c').messages.map((m) => m.text);
  const loaded = () => vi.waitFor(() => expect(s.held('c').loaded).toBe(true));
  return { client, s, stop, texts, loaded, say: (id: string) => s.outbox('c').add({ clientId: id, input: { text: id }, files: [] }) };
}
const history = (n: number) => { saved = Array.from({ length: n }, (_, i) => msg(i + 1)); };

describe('while the first page loads', () => {
  it('sends and keeps everything that is typed', async () => {
    history(3);
    const release = holding('GET ?limit=50');
    const t = open();
    await Promise.all([t.say('N1'), t.say('N2'), t.say('N3')]);
    release();
    await t.loaded();
    await vi.waitFor(() => expect(t.texts()).toEqual(['t1', 't2', 't3', 'N1', 'N2', 'N3']));
    expect(saved.map((m) => m.text)).toEqual(['t1', 't2', 't3', 'N1', 'N2', 'N3']);
    expect(t.s.store.all()).toEqual([]);
  });
  it('shows a message that arrives live, and one that was announced to nobody', async () => {
    history(9);
    const release = holding('GET ?limit=50');
    const t = open();
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    saved.push(msg(10), msg(11));
    t.s.receive(msg(11));
    release();
    await vi.waitFor(() => expect(t.s.held('c').messages.map((m) => m.seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]));
  });
  it('does not lose a translation that finishes meanwhile', async () => {
    saved = [msg(1, { translations: { zh: tr('PENDING') } })];
    const release = holding('GET ?limit=50');
    const t = open();
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    t.s.translated('c', 'm1', tr('DONE', '你好'));
    release();
    await t.loaded();
    expect(t.s.held('c').messages[0]!.translations.zh!.text).toBe('你好');
  });
});

describe('after being away', () => {
  it('fetches translations and cards that changed, also far back, and what is new', async () => {
    history(150);
    saved[4] = msg(5, { translations: { zh: tr('PENDING') } });
    saved[6] = msg(7, { card: { type: 'ORDER', order: null } });
    const t = open();
    await t.loaded();
    await t.s.older('c', 1);
    expect(t.s.held('c').messages).toHaveLength(150);
    saved[4] = msg(5, { translations: { zh: tr('DONE', '五') } });
    saved[6] = msg(7, { card: { type: 'ORDER', order: { id: 'o', number: 'O-1', status: 'SHIPPED', total: 1, currency: 'USD', title: {}, itemCount: 1 } } });
    saved[149] = msg(150, { text: 'corrected' });
    saved.push(msg(151));
    await t.client.invalidateQueries({ queryKey: ['thread'] });
    const now = t.s.held('c').messages;
    expect(now[4]!.translations.zh!.text).toBe('五');
    expect(now[6]!.card).toMatchObject({ order: { status: 'SHIPPED' } });
    expect(now.slice(-2).map((m) => m.text)).toEqual(['corrected', 't151']);
  });
});

it('does not pull in the history when an old card changes', async () => {
  history(125);
  const t = open();
  await t.loaded();
  asked = [];
  t.s.receive(msg(15, { card: { type: 'ORDER', order: null } }));
  await new Promise((r) => setTimeout(r, 10));
  expect(asked).toEqual([]);
  expect(t.s.held('c').messages[0]!.seq).toBe(76);
});
it('loads back to a far message in a few requests and without a hole', async () => {
  history(2000);
  const t = open();
  await t.loaded();
  asked = [];
  await t.s.older('c', 20);
  expect(t.s.held('c').messages.map((m) => m.seq)).toEqual(Array.from({ length: 2000 }, (_, i) => i + 1));
  expect(asked.length).toBeLessThanOrEqual(20);
});
it('does not start a thread from a lone live message', async () => {
  history(9);
  const t = open();
  t.stop();
  const other = new ChatSession(new QueryClient(), 'u');
  other.receive(msg(9));
  expect(other.held('c')).toMatchObject({ loaded: false, messages: [] });
});

describe('two people, one browser', () => {
  it('does not send after the next sign-in what was deleted at sign-out in another tab', async () => {
    vi.stubGlobal('window', { localStorage: fakeDisk() });
    const [one, two] = [new ChatSession(new QueryClient(), 'u'), new ChatSession(new QueryClient(), 'u')];
    one.open();
    // The first tab has it and is waiting; the second one signs out.
    one.store.add({ clientId: 'a', conversationId: 'c', input: { text: 'Never mind' }, files: [] });
    two.sync();
    two.forget();
    one.sync();
    expect(one.store.all()).toEqual([]);
    new ChatSession(new QueryClient(), 'u').open();
    one.nudge();
    await new Promise((r) => setTimeout(r, 20));
    expect(saved).toEqual([]);
  });
});

describe('answers', () => {
  it('that break off half way are a lost connection, not an empty answer', async () => {
    vi.stubGlobal('fetch', async () => new Response(new ReadableStream({ start: (c) => { c.enqueue(new TextEncoder().encode('{"id":')); c.error(new TypeError('terminated')); } })));
    await expect(api.post('/x')).rejects.toMatchObject({ status: 0 });
  });
  it('that never come end when the time is up', async () => {
    vi.stubGlobal('fetch', (_: string, o: RequestInit) => new Promise((_ok, no) => o.signal!.addEventListener('abort', () => no(o.signal!.reason))));
    await expect(api.post('/x', {}, AbortSignal.timeout(5))).rejects.toMatchObject({ status: 0 });
    const off = new AbortController();
    const call = api.get('/x', off.signal);
    off.abort();
    await expect(call).rejects.toMatchObject({ name: 'AbortError' });
  });
  it('without a body are fine, and a proxy page keeps its status', async () => {
    expect(await readResponse(new Response(''))).toBeNull();
    await expect(readResponse(new Response('<h1>Bad gateway</h1>', { status: 502 }))).rejects.toMatchObject({ status: 502 });
  });
});
