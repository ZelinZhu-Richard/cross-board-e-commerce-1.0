import { describe, expect, it } from 'vitest';
import type { MessageView, TranslationView } from '@zelo/shared';
import { addPage, EMPTY, hasGap, mayHaveChanged, receive, refresh, solidUntil, translate, upsert } from '../src/components/chat/thread-state';

const tr = (status: TranslationView['status'], text: string | null = null): TranslationView => ({ locale: 'zh', status, text, machineText: text, correctedBy: null, correctedByOrgId: null, figures: [], issues: null });
const msg = (seq: number, over: Partial<MessageView> = {}): MessageView => ({ id: `m${seq}`, conversationId: 'c', seq, clientId: `k${seq}`, kind: 'TEXT', sender: null, senderOrgId: null, text: `t${seq}`, locale: 'en', figures: [], translations: {}, files: [], card: null, system: null, replyTo: null, createdAt: '2026-01-01T00:00:00Z', ...over });

describe('thread state', () => {
  it('orders and de-duplicates messages from any source', () => {
    const s = upsert(upsert(EMPTY, [msg(3), msg(1)]), [msg(2), msg(3)]);
    expect(s.messages.map((m) => m.seq)).toEqual([1, 2, 3]);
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
  it('leaves an old card out until the reader scrolls to it', () => {
    const s = addPage(EMPTY, { items: [msg(76), msg(77)], hasMoreBefore: true, lastSeq: 77 }, 'latest');
    expect(receive(s, msg(15))).toBe(s);
    expect(receive(s, msg(76, { text: 'new' })).messages.map((m) => m.text)).toEqual(['new', 't77']);
    expect(refresh(s, [msg(15), msg(77, { text: 'new' })]).messages.map((m) => m.text)).toEqual(['t76', 'new']);
  });
  it('asks again about recent messages, cards and unfinished translations only', () => {
    const many = Array.from({ length: 60 }, (_, i) => msg(i + 1, i === 2 ? { translations: { zh: tr('PENDING') } } : i === 4 ? { card: { type: 'ORDER', order: null } } : i === 5 ? { translations: { zh: tr('DONE', '好') } } : {}));
    expect(mayHaveChanged(many)).toEqual(['m3', 'm5', ...many.slice(10).map((m) => m.id)]);
  });
});
