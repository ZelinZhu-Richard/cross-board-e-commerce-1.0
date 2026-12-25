import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FileView, MessageView, SendMessageInput } from '@zelo/shared';
import { ApiFailure } from '../src/lib/api';
import { attach } from '../src/components/chat/attachments';
import { Outbox, type OutboxDeps } from '../src/components/chat/outbox';
import { PendingStore } from '../src/components/chat/pending-store';
import { fakeDisk } from './fake-disk';

const offline = () => new ApiFailure(0, 'INTERNAL', 'Network unavailable');
/** A pretend server that saves by client id, like the real one. */
function server() {
  const saved: string[] = [];
  const files: Record<string, string[] | undefined> = {};
  const save = (i: SendMessageInput) => { if (!saved.includes(i.clientId)) saved.push(i.clientId); files[i.clientId] = i.fileIds; return { id: i.clientId, clientId: i.clientId, seq: saved.indexOf(i.clientId) + 1 } as MessageView; };
  return { saved, files, save };
}
type Script = (call: number, input: SendMessageInput) => 'ok' | 'lost' | 'silent' | Error;
/** One tab, following a script of failures. Tabs share a disk and a server. */
function tab(script: Script, o: { disk?: ReturnType<typeof fakeDisk>; server?: ReturnType<typeof server>; slow?: Record<string, number>; deps?: Partial<OutboxDeps> } = {}) {
  const to = o.server ?? server();
  const store = new PendingStore('u', o.disk ?? fakeDisk());
  const seen: MessageView[] = [];
  let calls = 0;
  const box = new Outbox({
    store, conversationId: 'c', delay: () => 1, saved: (m) => void seen.push(m), ...o.deps,
    post: async (input) => {
      const what = script(calls++, input);
      if (what === 'silent') return new Promise<never>(() => undefined);
      await new Promise((r) => setTimeout(r, o.slow?.[input.clientId] ?? 0));
      if (what instanceof Error) throw what;
      const m = to.save(input);
      if (what === 'lost') throw offline();
      return m;
    },
  });
  const add = (id: string) => box.add({ clientId: id, input: { text: id }, files: [] });
  return { box, add, store, seen, saved: to.saved, files: to.files, calls: () => calls, states: () => store.of('c').map((p) => `${p.clientId} ${p.state}`) };
}

describe('order', () => {
  it('keeps the order even when the first message is slow', async () => {
    const t = tab(() => 'ok', { slow: { a: 15 } });
    await Promise.all([t.add('a'), t.add('b'), t.add('c')]);
    expect(t.saved).toEqual(['a', 'b', 'c']);
    expect(t.states()).toEqual([]);
    expect(t.seen.map((m) => m.seq)).toEqual([1, 2, 3]);
  });
  it('waits out a lost connection without letting anything overtake', async () => {
    const t = tab((n) => (n < 9 ? offline() : 'ok'));
    await Promise.all([t.add('a'), t.add('b')]);
    expect(t.saved).toEqual(['a', 'b']);
  });
  it.each([502, 503, 504, 429])('waits out a server that is away with %i, however long it takes', async (status) => {
    const t = tab((n) => (n < 40 ? new ApiFailure(status, 'INTERNAL', 'restarting') : 'ok'));
    await Promise.all([t.add('a'), t.add('b')]);
    expect(t.saved).toEqual(['a', 'b']);
  });
  it('does not save twice when only the answer was lost', async () => {
    const t = tab((n) => (n === 0 ? 'lost' : 'ok'));
    await Promise.all([t.add('a'), t.add('b')]);
    expect(t.saved).toEqual(['a', 'b']);
    expect(t.seen.map((m) => m.seq)).toEqual([1, 2]);
  });
  it('does not take the page of a sign-in network for the server', async () => {
    const real = server();
    let n = 0;
    const t = tab(() => 'ok', { server: real, deps: {} });
    const box = new Outbox({ store: t.store, conversationId: 'c', delay: () => 1, saved: () => undefined, post: async (i) => (n++ ? real.save(i) : (null as unknown as MessageView)) });
    await box.add({ clientId: 'a', input: { text: 'a' }, files: [] });
    expect([n, real.saved]).toEqual([2, ['a']]);
  });
});

describe('refusals', () => {
  it('sets a refused message aside, sends the rest, and keeps its text for another try', async () => {
    let refuse = true;
    const t = tab((_, i) => (i.clientId === 'a' && refuse ? new ApiFailure(400, 'VALIDATION', 'no') : 'ok'));
    const first = t.add('a');
    const second = t.add('b');
    await expect(first).rejects.toMatchObject({ status: 400 });
    await second;
    expect(t.states()).toEqual(['a failed']);
    refuse = false;
    await t.box.retry('a');
    expect(t.saved).toEqual(['b', 'a']);
  });
  it('gives up on a message that keeps breaking the server, so it cannot block the others', async () => {
    const t = tab((_, i) => (i.clientId === 'a' ? new ApiFailure(500, 'INTERNAL', 'broken') : 'ok'));
    const first = expect(t.add('a')).rejects.toMatchObject({ status: 500 });
    await t.add('b');
    await first;
    expect(t.saved).toEqual(['b']);
  });
  it('stops for a message the person threw away while waiting', async () => {
    const t = tab((n) => (n < 3 ? offline() : 'ok'));
    void t.add('a');
    const second = t.add('b');
    t.box.discard('a');
    await second;
    expect(t.saved).toEqual(['b']);
  });
});

describe('a request without an answer', () => {
  it('is given up after a while and sent again under the same id', async () => {
    const t = tab((n) => (n === 0 ? 'silent' : 'ok'), { deps: { timeout: 10 } });
    await Promise.all([t.add('a'), t.add('b')]);
    expect(t.saved).toEqual(['a', 'b']);
  });
  it('is cut off when the connection comes back, but not one that has only just gone out', async () => {
    const now = vi.spyOn(Date, 'now');
    const start = Date.now();
    const t = tab((n) => (n === 0 ? 'silent' : 'ok'));
    const done = t.add('a');
    await new Promise((r) => setTimeout(r, 5));
    t.box.nudge();
    await new Promise((r) => setTimeout(r, 5));
    expect(t.calls()).toBe(1);
    now.mockReturnValue(start + 6000);
    t.box.nudge();
    await done;
    expect(t.saved).toEqual(['a']);
    now.mockRestore();
  });
  it('no longer holds up the rest once its message is seen in the thread', async () => {
    const t = tab((_, i) => (i.clientId === 'a' ? 'silent' : 'ok'));
    const a = t.add('a');
    const b = t.add('b');
    await new Promise((r) => setTimeout(r, 5));
    t.box.drop('a');
    await Promise.all([a, b]);
    expect(t.saved).toEqual(['b']);
  });
});

describe('files', () => {
  const view = (id: string) => ({ id, name: id, mime: 'image/png' }) as FileView;
  it('waits for the upload, and later messages wait behind it', async () => {
    let ready = (_: FileView) => {};
    const t = tab(() => 'ok');
    const file = attach({ name: 'logo.png' } as File, () => new Promise((r) => { ready = r; }));
    const a = t.box.add({ clientId: 'a', input: { text: 'Our logo' }, files: [file] });
    const b = t.add('b');
    await new Promise((r) => setTimeout(r, 5));
    expect(t.saved).toEqual([]);
    ready(view('f1'));
    await Promise.all([a, b]);
    expect(t.saved).toEqual(['a', 'b']);
    expect(t.files).toEqual({ a: ['f1'], b: undefined });
  });
  it('tries an upload again after a lost connection, and gives up on a file the server refuses', async () => {
    let n = 0;
    const t = tab(() => 'ok');
    await t.box.add({ clientId: 'a', input: {}, files: [attach({ name: 'a.png' } as File, async () => { if (n++ < 2) throw offline(); return view('f'); })] });
    expect(t.files.a).toEqual(['f']);
    const bad = t.box.add({ clientId: 'b', input: { text: 'keep me' }, files: [attach({ name: 'b.zip' } as File, async () => { throw new ApiFailure(415, 'FILE_TYPE', 'no'); })] });
    await expect(bad).rejects.toMatchObject({ code: 'FILE_TYPE' });
    expect(t.store.of('c')).toMatchObject([{ state: 'failed', input: { text: 'keep me' } }]);
  });
  it('does not hold up the words behind a file while the server takes no files', async () => {
    const t = tab(() => 'ok');
    let tries = 0;
    const file = t.box.add({ clientId: 'a', input: { text: 'Our logo' }, files: [attach({ name: 'a.png' } as File, async () => { tries++; throw new ApiFailure(503, 'UPLOADS_PAUSED', 'full'); })] });
    const words = t.add('b');
    await expect(file).rejects.toMatchObject({ code: 'UPLOADS_PAUSED' });
    await words;
    expect([t.saved, t.states(), tries]).toEqual([['b'], ['a failed'], 1]);
  });
  it('asks for the file again when the server no longer has it, instead of failing for ever', async () => {
    const t = tab(() => new ApiFailure(400, 'VALIDATION', 'missing', { fileIds: 'Attach the file again' }));
    await expect(t.box.add({ clientId: 'a', input: { text: 'Our logo' }, files: [{ key: 'k', name: 'a.png', view: view('old') }] })).rejects.toMatchObject({ status: 400 });
    expect(t.store.of('c')).toMatchObject([{ state: 'failed', input: { text: 'Our logo' }, files: [{ name: 'a.png', view: null }] }]);
  });
  it('keeps the words, and says which file is missing, when the page closed during the upload', async () => {
    const disk = fakeDisk();
    const before = tab(() => 'ok', { disk });
    void before.box.add({ clientId: 'a', input: { text: 'Our logo' }, files: [attach({ name: 'logo.png' } as File, () => new Promise(() => undefined))] });
    before.store.release();
    const after = tab(() => 'ok', { disk });
    after.box.nudge();
    await vi.waitFor(() => expect(after.states()).toEqual(['a failed']));
    expect(after.store.of('c')[0]).toMatchObject({ input: { text: 'Our logo' }, files: [{ name: 'logo.png', view: null }] });
    expect(after.saved).toEqual([]);
  });
});

describe('across tabs and visits', () => {
  it('sends what an earlier visit left behind, in its order, before anything new', async () => {
    const disk = fakeDisk();
    const before = tab(() => offline(), { disk, deps: { delay: () => 60_000 } });
    void before.add('a'); void before.add('b');
    await new Promise((r) => setTimeout(r, 5));
    before.store.release();
    const after = tab(() => 'ok', { disk });
    expect(after.states()).toEqual(['a waiting', 'b sending']);
    await after.add('c');
    expect(after.saved).toEqual(['a', 'b', 'c']);
    expect(disk.length).toBe(0);
  });
  it('hands over at once, even when closing the page is what cut the request off', async () => {
    const disk = fakeDisk();
    const before = tab(() => offline(), { disk, slow: { a: 20 }, deps: { delay: () => 60_000 } });
    void before.add('a');
    await new Promise((r) => setTimeout(r, 5));
    before.store.release();
    await vi.waitFor(() => expect(before.states()).toEqual(['a waiting']));
    const after = tab(() => 'ok', { disk });
    after.box.nudge();
    await vi.waitFor(() => expect(after.saved).toEqual(['a']), 1000);
  });
  it('leaves a message to the tab that is sending it, and keeps its own behind it', async () => {
    const disk = fakeDisk();
    const to = server();
    const one = tab(() => 'ok', { disk, server: to, slow: { a: 30 } });
    const two = tab(() => 'ok', { disk, server: to });
    disk.tabs.push(one.store, two.store);
    await Promise.all([one.add('a'), two.add('b')]);
    expect(to.saved).toEqual(['a', 'b']);
    expect(one.calls()).toBe(1);
  });
  it('does not ask the server about a message another tab is just sending', async () => {
    const disk = fakeDisk();
    const one = tab(() => 'silent', { disk });
    void one.add('a');
    const two = tab(() => 'ok', { disk });
    two.box.nudge();
    await new Promise((r) => setTimeout(r, 10));
    expect(two.states()).toEqual(['a sending']);
    expect(two.calls()).toBe(0);
  });
  it('does not send what was thrown away in another tab', async () => {
    const disk = fakeDisk();
    const one = tab(() => offline(), { disk, deps: { delay: () => 60_000 } });
    void one.add('a');
    const two = tab(() => 'ok', { disk });
    one.box.discard('a');
    await two.add('b');
    expect(two.saved).toEqual(['b']);
    expect(two.states()).toEqual([]);
  });
  it('takes over from a tab that went silent', async () => {
    const disk = fakeDisk();
    const dead = tab(() => 'silent', { disk });
    void dead.add('a');
    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 26_000);
    const next = tab(() => 'ok', { disk });
    await next.add('b');
    expect(next.saved).toEqual(['a', 'b']);
    now.mockRestore();
  });
  it('sends nothing while somebody else is signed in', async () => {
    vi.useFakeTimers();
    let me = false;
    const t = tab(() => 'ok', { deps: { allowed: () => me } });
    const done = t.add('a');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(t.calls()).toBe(0);
    me = true;
    await vi.advanceTimersByTimeAsync(10_100);
    await done;
    vi.useRealTimers();
  });
});

describe('the store', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  const put = (s: PendingStore, id: string, conversationId = 'c') => s.add({ clientId: id, conversationId, input: { text: id }, files: [] });
  it('goes on in memory when the disk is full or blocked, and says that it is only there', () => {
    const full = new PendingStore('u', fakeDisk({ full: true }));
    expect(put(full, 'a').kept).toBe(false);
    expect(full.of('c')).toHaveLength(1);
    const none = new PendingStore('u', null);
    put(none, 'a');
    none.update('a', { state: 'failed' });
    expect(none.of('c')).toMatchObject([{ state: 'failed', kept: false }]);
  });
  it('keeps people and conversations apart', () => {
    const disk = fakeDisk();
    put(new PendingStore('u', disk), 'a');
    const same = new PendingStore('u', disk);
    put(same, 'b', 'other');
    expect(same.of('c').map((p) => p.clientId)).toEqual(['a']);
    expect(new PendingStore('v', disk).all()).toEqual([]);
  });
  it('keeps the order when the clock goes back', () => {
    const s = new PendingStore('u', fakeDisk());
    vi.setSystemTime(2000); put(s, 'b');
    vi.setSystemTime(1000); put(s, 'a');
    expect(s.of('c').map((p) => p.clientId)).toEqual(['b', 'a']);
  });
  it('leaves nothing behind after sign-out, not even when another tab still has it', () => {
    const disk = fakeDisk();
    const one = new PendingStore('u', disk);
    put(one, 'a');
    const two = new PendingStore('u', disk);
    one.clear();
    two.sync();
    expect(two.of('c')).toMatchObject([{ clientId: 'a', gone: true }]);
    two.update('a', { state: 'failed' });
    expect(disk.length).toBe(0);
  });
  it('ignores damaged entries', () => {
    const disk = fakeDisk();
    disk.setItem('outbox:u:x', '{"half');
    disk.setItem('outbox:u:y', 'null');
    expect(new PendingStore('u', disk).all()).toEqual([]);
  });
});
