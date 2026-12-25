import { expect, it } from 'vitest';
import type { MessageView, SendMessageInput } from '@zelo/shared';
import { ApiFailure } from '../src/lib/api';
import { Outbox } from '../src/components/chat/outbox';
import { drop, EMPTY, type ThreadState } from '../src/components/chat/thread-state';

const offline = () => new ApiFailure(0, 'INTERNAL', 'Network unavailable');
/** A pretend server that saves by client id, like the real one, and follows a script of failures. */
function setup(script: (call: number, input: SendMessageInput) => 'ok' | 'lost' | Error, slow: Record<string, number> = {}) {
  let state: ThreadState = EMPTY;
  let calls = 0;
  const saved: string[] = [];
  const box = new Outbox({
    read: () => state, change: (fn) => { state = fn(state); }, delay: () => 1,
    post: async (input) => {
      const what = script(calls++, input);
      await new Promise((r) => setTimeout(r, slow[input.clientId] ?? 0));
      if (what instanceof Error) throw what;
      if (!saved.includes(input.clientId)) saved.push(input.clientId);
      if (what === 'lost') throw offline();
      return { id: input.clientId, clientId: input.clientId, seq: saved.indexOf(input.clientId) + 1, text: input.text, translations: {} } as MessageView;
    },
  });
  const add = (id: string) => box.add({ clientId: id, input: { clientId: id, text: id }, files: [], createdAt: '' });
  return { box, add, saved, get state() { return state; }, set: (fn: (s: ThreadState) => ThreadState) => { state = fn(state); } };
}

it('keeps the order even when the first message is slow', async () => {
  const t = setup(() => 'ok', { a: 15 });
  await Promise.all([t.add('a'), t.add('b'), t.add('c')]);
  expect(t.saved).toEqual(['a', 'b', 'c']);
  expect(t.state.pending).toEqual([]);
});
it('waits out a lost connection without letting anything overtake', async () => {
  const t = setup((n) => (n < 9 ? offline() : 'ok'));
  await Promise.all([t.add('a'), t.add('b')]);
  expect(t.saved).toEqual(['a', 'b']);
});
it('does not save twice when only the answer was lost', async () => {
  const t = setup((n) => (n === 0 ? 'lost' : 'ok'));
  await Promise.all([t.add('a'), t.add('b')]);
  expect(t.saved).toEqual(['a', 'b']);
  expect(t.state.messages.map((m) => m.seq)).toEqual([1, 2]);
});
it('sets a refused message aside, sends the rest, and keeps its text for another try', async () => {
  let refuse = true;
  const t = setup((_, i) => (i.clientId === 'a' && refuse ? new ApiFailure(400, 'VALIDATION', 'no') : 'ok'));
  const first = t.add('a');
  const second = t.add('b');
  await expect(first).rejects.toMatchObject({ status: 400 });
  await second;
  expect(t.state.pending).toMatchObject([{ clientId: 'a', state: 'failed' }]);
  refuse = false;
  await t.box.retry('a');
  expect(t.saved).toEqual(['b', 'a']);
});
it('gives up on a message that keeps breaking the server, so it cannot block the others', async () => {
  const t = setup((_, i) => (i.clientId === 'a' ? new ApiFailure(500, 'INTERNAL', 'broken') : 'ok'));
  const first = expect(t.add('a')).rejects.toMatchObject({ status: 500 });
  await t.add('b');
  await first;
  expect(t.saved).toEqual(['b']);
});
it('stops for a message the person discarded while waiting', async () => {
  const t = setup((n) => (n < 3 ? offline() : 'ok'));
  void t.add('a');
  const second = t.add('b');
  t.set((s) => drop(s, 'a'));
  await second;
  expect(t.saved).toEqual(['b']);
});
