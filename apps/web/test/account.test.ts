import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { NOTIFICATION_TYPES, ORDER_STAGES, type NotificationView } from '@zelo/shared';
import { homeFor, safeNext } from '../src/components/account/next-path';
import { describeNotification, withNotice } from '../src/components/account/notification-text';

describe('safeNext', () => {
  it.each([
    ['/messages', '/messages'],
    ['/messages/abc?at=3#m3', '/messages/abc?at=3#m3'],
    ['/market?q=%E5%B8%BD%E5%AD%90&page=2', '/market?q=%E5%B8%BD%E5%AD%90&page=2'],
    ['/market?q=帽子', '/market?q=%E5%B8%BD%E5%AD%90'],
    ['/zh/orders/1', '/orders/1'],
    ['/en', '/'],
    ['/', '/'],
    ['/energy', '/energy'],
    ['/a/../orders', '/orders'],
    ['/market?back=https://other.example', '/market?back=https://other.example'],
    ['/loginhelp', '/loginhelp'],
  ])('keeps %s', (value, path) => expect(safeNext(value)).toBe(path));

  it.each([
    '//evil.example', '///evil.example', '/\\evil.example', '\\\\evil.example', '\\/evil.example', '/orders\\..\\x',
    'https://evil.example', 'http:/evil.example', 'javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,x', 'evil.example', 'orders', '?next=/x', '#x', '',
    '/\t/evil.example', '/\n/evil.example', '/\r/evil.example', '\t//evil.example', ' /orders', '/orders ', '/\u0000/evil.example', '/orders\u007f', '/\u0085/evil.example', '/\u2028/evil.example',
    // Each of these becomes "//evil.example" once the path is worked out or the language is taken off.
    '/a/..//evil.example', '/.//evil.example', '/%2e//evil.example', '/%2E%2e//evil.example', '/en//evil.example', '/zh/..//evil.example', '/en/.//evil.example',
    '/login', '/login?next=/login', '/zh/login', '/register', '/register/x', '/api/auth/me', '/en/api/auth/me',
    `/${'a'.repeat(1000)}`,
  ])('refuses %j', (value) => expect(safeNext(value)).toBeNull());

  it('refuses anything that is not one text value', () => { for (const v of [undefined, null, 5, {}, ['/orders'], ['//evil.example', '/orders']]) expect(safeNext(v)).toBeNull(); });

  it('always stays on the site when a browser follows it', () => {
    for (const v of ['/a/b', '/x?y=//z', '/zh/@evil.example', '/%5cevil.example', '/%2fevil.example', '/%09/evil.example', '/:80', '/;//x']) {
      const path = safeNext(v);
      expect(new URL(`/en${path}`, 'https://site.example').origin).toBe('https://site.example');
      expect(new URL(path!, 'https://site.example').origin).toBe('https://site.example');
    }
  });

  it('starts each kind of person in the right place', () => {
    const org = (type: 'BUYER' | 'SUPPLIER') => ({ id: 'o', type, slug: 's', name: 'n', names: {}, role: 'OWNER' as const });
    expect(homeFor({ isAdmin: false, org: org('BUYER') })).toBe('/');
    expect(homeFor({ isAdmin: false, org: org('SUPPLIER') })).toBe('/dashboard');
    expect(homeFor({ isAdmin: true, org: null })).toBe('/admin');
    expect(homeFor({ isAdmin: false, org: null })).toBe('/');
  });
});

/** The params every notify call in apps/api/src really sends. */
const SENT: [string, NotificationView['params']][] = [
  ['NEW_MESSAGE', { from: 'Li', subject: 'Totes' }], ['NEW_CONVERSATION', { from: 'Li', subject: 'Totes' }], ['RFQ_RECEIVED', { from: 'Li', subject: 'Totes' }],
  ...(['QUOTE_RECEIVED', 'QUOTE_ACCEPTED', 'QUOTE_DECLINED'] as const).map((t): [string, NotificationView['params']] => [t, { from: 'Li', number: 'Q-1', subject: 'Totes' }]),
  ...(['DESIGN_READY', 'DESIGN_APPROVED'] as const).map((t): [string, NotificationView['params']] => [t, { title: 'Wave', version: 2 }]),
  ['ORDER_PLACED', { number: 'Z-1', from: 'Harbor' }],
  ...ORDER_STAGES.map((stage): [string, NotificationView['params']] => ['ORDER_UPDATED', { number: 'Z-1', stage }]),
  ['ORDER_UPDATED', { number: 'Z-1', stage: 'CANCELLED', reason: 'Too late' }], ['ORDER_UPDATED', { number: 'Z-1', change: 'ADDRESS' }],
  ...['FULL', 'DEPOSIT', 'BEFORE_SHIPMENT', 'BALANCE'].map((label): [string, NotificationView['params']] => ['PAYMENT_MADE', { number: 'Z-1', label, amount: 12000, currency: 'USD' }]),
  ['VERIFICATION_RESULT', { status: 'VERIFIED', note: '' }], ['VERIFICATION_RESULT', { status: 'REJECTED', note: 'Blurred' }],
  ['PRODUCT_BLOCKED', { title: 'Tote', reason: 'Copied photo' }], ['COMPANY_SUSPENDED', { reason: 'Sold copies' }], ['COMPANY_REOPENED', {}],
];
const messages = (['en', 'zh'] as const).map((l) => JSON.parse(readFileSync(new URL(`../messages/${l}/account.json`, import.meta.url), 'utf8')).notifications);
const at = (o: unknown, key: string) => key.split('.').reduce<unknown>((v, k) => (v as Record<string, unknown> | undefined)?.[k], o);

describe('describeNotification', () => {
  it('has a sentence of its own, in both languages, for everything the API sends', () => {
    expect(new Set(SENT.map(([t]) => t))).toEqual(new Set(NOTIFICATION_TYPES));
    for (const [type, params] of SENT) {
      const d = describeNotification({ type, params });
      expect(d.key, `${type} ${JSON.stringify(params)}`).not.toBe('text.OTHER');
      for (const m of messages) {
        const text = at(m, d.key) as string;
        expect(text, d.key).toBeTypeOf('string');
        const given = [...Object.keys(d.args), ...(d.money ? ['amount'] : [])];
        for (const [, name] of text.matchAll(/\{(\w+)\}/g)) expect(given, d.key).toContain(name);
        if (d.payment) expect(at(m, `payment.${d.payment}`)).toBeTypeOf('string');
      }
    }
  });
  it('shows what a person wrote, and calls a reason a reason', () => {
    expect(describeNotification({ type: 'QUOTE_RECEIVED', params: { from: 'Li', number: 'Q-1', subject: 'Totes' } })).toMatchObject({ detail: 'Totes', isReason: false });
    expect(describeNotification({ type: 'ORDER_UPDATED', params: { number: 'Z-1', stage: 'CANCELLED', reason: 'Too late' } })).toMatchObject({ key: 'stage.CANCELLED', detail: 'Too late', isReason: true });
    expect(describeNotification({ type: 'VERIFICATION_RESULT', params: { status: 'REJECTED', note: 'Blurred' } })).toMatchObject({ detail: 'Blurred', isReason: true });
    expect(describeNotification({ type: 'PRODUCT_BLOCKED', params: { title: 'Tote', reason: '' } }).detail).toBeUndefined();
  });
  it('falls back to the plain line for unknown types and missing details', () => {
    for (const [type, params] of [
      ['SOMETHING_NEW', { from: 'x' }], ['toString', {}], ['NEW_MESSAGE', {}], ['QUOTE_ACCEPTED', { from: 'Li' }], ['ORDER_UPDATED', { number: 'Z-1', stage: 'MOON' }], ['ORDER_UPDATED', { stage: 'PAID' }],
      ['PAYMENT_MADE', { number: 'Z-1', amount: 5, currency: 'XXX' }], ['VERIFICATION_RESULT', { status: 'PENDING' }], ['NEW_MESSAGE', null],
    ] as [string, NotificationView['params']][]) expect(describeNotification({ type, params }).key, type).toBe('text.OTHER');
  });
});

it('puts a live notice first and replaces the one it refreshes', () => {
  const n = (id: string, createdAt: string, read = false): NotificationView => ({ id, type: 'NEW_MESSAGE', params: {}, href: null, read, createdAt });
  const list = [n('b', '2026-01-02'), n('a', '2026-01-01', true)];
  expect(withNotice(list, n('c', '2026-01-03')).map((x) => x.id)).toEqual(['c', 'b', 'a']);
  expect(withNotice(list, n('a', '2026-01-04'))).toEqual([n('a', '2026-01-04'), n('b', '2026-01-02')]);
});
