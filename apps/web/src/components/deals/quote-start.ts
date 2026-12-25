import { pickText, tierPrice, type AssistQuote, type AssistQuoteField, type ConversationDetail, type Currency, type Locale } from '@zelo/shared';
import { endOfDay } from '@/lib/parse';

/** A quote the assistant drafted from the chat, and the terms it did not find there. */
export interface ChatQuote { quote: AssistQuote; notInChat: AssistQuoteField[] }

/** When an offer ends: at the close of the chosen day here. A day nobody touched keeps the exact moment it had, whatever the time zones. */
export const validMoment = (day: string, before: { validUntil?: string; validMoment?: string }) => (before.validMoment && day === before.validUntil ? before.validMoment : endOfDay(day));

export interface PriceHint { kind: 'TARGET' | 'LIST'; amount: number; currency: Currency }
type Known = Pick<ConversationDetail, 'spec' | 'product'>;

/** Prices that are known before the supplier decides: what the buyer hopes to pay, and the supplier's own list price at this quantity. Shown beside the empty price, never put in it. */
export function priceHints({ spec, product }: Known, quantity: number | null): PriceHint[] {
  const target = spec?.fields.targetPrice;
  const list = product && quantity ? tierPrice(product.priceTiers, quantity) : null;
  return [
    ...(target?.amount ? [{ kind: 'TARGET' as const, ...target }] : []),
    ...(list ? [{ kind: 'LIST' as const, amount: list, currency: product!.currency as Currency }] : []),
  ];
}

/** Whether these words are simply the name of the listed product. Anything else may be other goods, so its author decides. */
export const isListed = (description: string, product: Known['product']) => Object.values(product?.title ?? {}).includes(description.trim());

/**
 * What a new quote starts with, in the words of the person writing it: the other side gets a translation beside them.
 * Price and production time are left out. Only the supplier can say them.
 */
export function quoteStart({ spec, product }: Known, locale: Locale): AssistQuote {
  const asked = spec?.fields.product;
  const description = asked && !isListed(asked, product) ? (spec!.locale === locale ? asked : (spec!.translations[locale]?.product ?? asked)) : pickText(product?.title, locale) || asked || '';
  return {
    currency: spec?.fields.targetPrice?.currency ?? (product?.currency as Currency | undefined) ?? 'USD',
    items: description ? [{ description, quantity: spec?.fields.quantity ?? product?.moq ?? 1, unitPrice: 0 }] : undefined,
  };
}
