import { describe, expect, it } from 'vitest';
import type { MessageView, TranslationView } from '@zelo/shared';
import { addPage, EMPTY, hasGap, queue, solidUntil, translate, upsert } from '../src/components/chat/thread-state';

const tr = (status: TranslationView['status'], text: string | null = null): TranslationView => ({ locale: 'zh', status, text, machineText: text, correctedBy: null, correctedByOrgId: null, figures: [], issues: null });
const msg = (seq: number, over: Partial<MessageView> = {}): MessageView => ({ id: `m${seq}`, conversationId: 'c', seq, clientId: `k${seq}`, kind: 'TEXT', sender: null, senderOrgId: null, text: `t${seq}`, locale: 'en', figures: [], translations: {}, files: [], card: null, system: null, replyTo: null, createdAt: '2026-01-01T00:00:00Z', ...over });

describe('thread state', () => {
  it('orders and de-duplicates messages from any source', () => {
    const s = upsert(upsert(EMPTY, [msg(3), msg(1)]), [msg(2), msg(3)]);
    expect(s.messages.map((m) => m.seq)).toEqual([1, 2, 3]);
  });
  it('replaces the waiting copy when the server confirms it', () => {
    const waiting = queue(EMPTY, { clientId: 'k1', input: { clientId: 'k1', text: 'hi' }, files: [], createdAt: '', state: 'sending' });
    expect(upsert(waiting, [msg(1)])).toMatchObject({ pending: [], messages: [{ seq: 1 }] });
  });
  it('never sends a finished translation back to waiting', () => {
    const live = translate(upsert(EMPTY, [msg(1, { translations: { zh: tr('PENDING') } })]), 'm1', tr('DONE', '你好'));
    expect(upsert(live, [msg(1, { translations: { zh: tr('PENDING') } })]).messages[0]!.translations.zh!.text).toBe('你好');
  });
  it('notices missing messages', () => {
    const s = upsert(EMPTY, [msg(10), msg(11), msg(14)]);
    expect(hasGap(s.messages)).toBe(true);
    expect(solidUntil(s.messages)).toBe(11);
    expect(hasGap(upsert(s, [msg(12), msg(13)]).messages)).toBe(false);
  });
  it('knows when the start has been reached', () => {
    const s = addPage(EMPTY, { items: [msg(5), msg(6)], hasMoreBefore: true, lastSeq: 6 }, 'latest');
    expect(s.hasMoreBefore).toBe(true);
    expect(addPage(s, { items: [1, 2, 3, 4].map((n) => msg(n)), hasMoreBefore: false, lastSeq: 6 }, 'before').hasMoreBefore).toBe(false);
  });
});
