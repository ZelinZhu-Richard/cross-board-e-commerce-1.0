import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LatestSender } from '../src/components/buying/latest-sender';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

function setup(fail?: (id: string, n: number) => boolean) {
  const sent: string[] = [];
  const settled: string[] = [];
  const open: (() => void)[] = [];
  const s = new LatestSender(
    (id, n) => { sent.push(`${id}=${n}`); return new Promise((ok, no) => open.push(() => (fail?.(id, n) ? no(new Error('no')) : ok()))); },
    (id, r) => settled.push(`${id}=${r.value}${r.latest ? '' : ' old'}${r.error ? ' failed' : ''}`), 400,
  );
  const answer = async () => { open.shift()!(); await vi.advanceTimersByTimeAsync(0); };
  return { s, sent, settled, answer };
}

describe('LatestSender', () => {
  it('waits for a pause and sends only the last number', async () => {
    const { s, sent } = setup();
    for (const n of [1, 12, 120]) { s.set('a', n); await vi.advanceTimersByTimeAsync(100); }
    expect(sent).toEqual([]);
    await vi.advanceTimersByTimeAsync(400);
    expect(sent).toEqual(['a=120']);
  });
  it('sends a number typed while another is on its way, after it and never at the same time', async () => {
    const { s, sent, settled, answer } = setup();
    s.set('a', 1); await vi.advanceTimersByTimeAsync(400);
    s.set('a', 2); s.set('b', 7); await vi.advanceTimersByTimeAsync(1000);
    expect(sent).toEqual(['a=1']);
    await answer(); await answer(); await answer();
    expect(sent).toEqual(['a=1', 'a=2', 'b=7']);
    expect(settled).toEqual(['a=1 old', 'a=2', 'b=7']);
  });
  it('flush does not wait for the pause and resolves once the server has everything', async () => {
    const { s, sent, answer } = setup();
    s.set('a', 5);
    let done = false;
    void s.flush().then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).toEqual(['a=5']); expect(done).toBe(false);
    await answer();
    expect(done).toBe(true); expect(s.waiting()).toEqual([]);
  });
  it('carries on after a failure and says which number failed', async () => {
    const { s, settled, answer } = setup((id) => id === 'a');
    s.set('a', 9); s.set('b', 3); await vi.advanceTimersByTimeAsync(400);
    await answer(); await answer();
    expect(settled).toEqual(['a=9 failed', 'b=3']);
  });
  it('does not send a number for a line that is being removed', async () => {
    const { s, sent } = setup();
    s.set('a', 9); s.drop('a');
    await vi.advanceTimersByTimeAsync(1000); await s.flush();
    expect(sent).toEqual([]);
  });
});
