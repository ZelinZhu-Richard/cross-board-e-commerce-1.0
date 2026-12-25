import { isCurrency, ORDER_STAGES, type Currency, type NotificationView } from '@zelo/shared';

type Args = Record<string, string | number>;
export interface NotificationText {
  /** Key and arguments below account.notifications. */
  key: string;
  args: Args;
  /** An amount in minor units, formatted for the reader and passed as {amount}. */
  money?: { amount: number; currency: Currency };
  /** Words a person wrote (subject, note), shown as they are. */
  detail?: string;
  /** The detail is a reason and is introduced as one. */
  isReason?: boolean;
  /** Which payment it was. */
  payment?: string;
}

const PLAIN: NotificationText = { key: 'text.OTHER', args: {} };
/** What each type needs to make a sentence. Without it the notice becomes the plain line, never a broken one. */
const NEEDS: Record<string, string[]> = {
  NEW_MESSAGE: ['from'], NEW_CONVERSATION: ['from'], RFQ_RECEIVED: ['from'],
  QUOTE_RECEIVED: ['from', 'number'], QUOTE_ACCEPTED: ['from', 'number'], QUOTE_DECLINED: ['from', 'number'],
  DESIGN_READY: ['title', 'version'], DESIGN_APPROVED: ['title', 'version'],
  ORDER_PLACED: ['from', 'number'], PRODUCT_BLOCKED: ['title'],
};
const PAYMENTS = ['FULL', 'DEPOSIT', 'BEFORE_SHIPMENT', 'BALANCE'];

export function describeNotification({ type, params }: Pick<NotificationView, 'params'> & { type: string }): NotificationText {
  const p = params ?? {};
  const has = (...names: string[]) => names.every((n) => p[n] !== undefined && p[n] !== null && p[n] !== '');
  const written = (name: string) => (has(name) ? String(p[name]) : undefined);

  if (type === 'ORDER_UPDATED') {
    if (!has('number')) return PLAIN;
    const args = { number: p.number! };
    if (p.change === 'ADDRESS') return { key: 'text.ADDRESS', args };
    if (p.change === 'DESIGN') return has('title', 'version') ? { key: 'text.DESIGN', args: { ...args, title: p.title!, version: p.version! } } : PLAIN;
    if (!(ORDER_STAGES as readonly unknown[]).includes(p.stage)) return PLAIN;
    return { key: `stage.${p.stage}`, args, detail: written('reason'), isReason: true };
  }
  if (type === 'PAYMENT_MADE') {
    if (!has('number', 'amount', 'currency') || !isCurrency(p.currency) || typeof p.amount !== 'number') return PLAIN;
    return { key: 'text.PAYMENT_MADE', args: { number: p.number! }, money: { amount: p.amount, currency: p.currency }, payment: PAYMENTS.find((x) => x === p.label) };
  }
  if (type === 'VERIFICATION_RESULT') {
    if (p.status !== 'VERIFIED' && p.status !== 'REJECTED') return PLAIN;
    return { key: `text.${p.status}`, args: {}, detail: written('note'), isReason: p.status === 'REJECTED' };
  }
  if (type === 'COMPANY_SUSPENDED') return { key: `text.${type}`, args: {}, detail: written('reason'), isReason: true };
  if (type === 'COMPANY_REOPENED') return { key: `text.${type}`, args: {} };
  const needs = Object.hasOwn(NEEDS, type) ? NEEDS[type] : undefined;
  if (!needs || !has(...needs)) return PLAIN;
  return {
    key: `text.${type}`, args: Object.fromEntries(needs.map((n) => [n, p[n]!])),
    detail: type === 'PRODUCT_BLOCKED' ? written('reason') : written('subject'), isReason: type === 'PRODUCT_BLOCKED',
  };
}

/** Adds a live notice, or replaces the one it refreshes, newest first. */
export function withNotice(list: NotificationView[], n: NotificationView): NotificationView[] {
  return [n, ...list.filter((x) => x.id !== n.id)].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
