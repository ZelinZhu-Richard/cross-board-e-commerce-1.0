import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { describe, expect, it } from 'vitest';
import { SYSTEM_EVENTS, type Locale, type MessageView, type SystemNote } from '@zelo/shared';
import { MessageBody } from '../src/components/chat/message-body';
import { useSystemText } from '../src/components/chat/system-text';
import { ToastProvider } from '../src/components/ui/feedback';
import { loadMessages } from '../src/i18n/messages';

const words = { en: await loadMessages('en'), zh: await loadMessages('zh') };
/** The words on screen, without the markup. */
const read = (locale: Locale, el: ReactElement) => renderToStaticMarkup(createElement(NextIntlClientProvider, { locale, messages: words[locale], timeZone: 'UTC', children: createElement(ToastProvider, null, el) })).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const Said = ({ note }: { note: SystemNote }) => useSystemText()(note);
const say = (locale: Locale, event: SystemNote['event'], params: SystemNote['params']) => read(locale, createElement(Said, { note: { event, params } })).trim();

describe('what happened, in the words of the reader', () => {
  it('says which stage, which amount and which record', () => {
    expect(say('en', 'ORDER_STAGE', { number: 'O-1', stage: 'PRODUCTION' })).toBe('Order O-1: In production');
    expect(say('zh', 'ORDER_STAGE', { number: 'O-1', stage: 'PRODUCTION' })).toBe('订单 O-1：大货生产中');
    expect(say('en', 'PAYMENT_MADE', { number: 'O-1', label: 'DEPOSIT', amount: 30_050, currency: 'USD' })).toBe('Order O-1: payment of $300.50 recorded (simulated)');
    expect(say('zh', 'PAYMENT_MADE', { number: 'O-1', label: 'DEPOSIT', amount: 30_050, currency: 'CNY' })).toBe('订单 O-1 已登记付款 ¥300.50（模拟）');
  });
  it('has a sentence for everything that can happen', () => {
    const params = { number: 'O-1', version: 2, title: 'Logo', name: 'Lin', stage: 'SHIPPED', amount: 100, currency: 'USD', reason: 'x' };
    for (const event of SYSTEM_EVENTS) for (const l of ['en', 'zh'] as const) expect(say(l, event, params), `${l} ${event}`).not.toMatch(/chat\.|[{}]|^$/);
  });
});

it('names the language of a message in the language of the page', () => {
  const m = { id: 'm', text: 'We need 500 caps', locale: 'en', figures: [], files: [], translations: { zh: { locale: 'zh', status: 'DONE', text: '我们需要500顶帽子', figures: [], issues: null, correctedBy: null } } } as unknown as MessageView;
  const body = (mine: boolean) => createElement(MessageBody, { message: m, mine, otherLocale: 'zh', showBoth: true, onTranslation: () => undefined });
  expect(read('zh', body(false))).toContain('原文（英文）');
  expect(read('en', body(true))).toContain('Chinese');
  expect(read('en', body(true))).not.toContain('简体中文');
});
