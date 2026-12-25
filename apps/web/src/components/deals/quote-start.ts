import { tierPrice, type ConversationDetail, type Currency, type LocalizedText, type QuoteDraft } from '@zelo/shared';

/** Longest description a quote line takes, see quoteBodySchema. */
const MAX_DESCRIPTION = 300;

/** "Canvas tote bag / 帆布托特包": both sides read the same quote and the same order, so its lines name the goods in both languages. */
export function inBothLanguages(text: LocalizedText): string {
  const names = [...new Set([text.en, text.zh].map((x) => x?.trim()).filter((x) => !!x))] as string[];
  const both = names.join(' / ');
  return both.length <= MAX_DESCRIPTION ? both : (names[0] ?? '').slice(0, MAX_DESCRIPTION);
}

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

/** What a new quote starts with. The price is left out: only the supplier can say it. */
export function quoteStart({ spec, product }: Known): QuoteDraft {
  const named = spec?.fields.product;
  const titles = Object.values(product?.title ?? {});
  // The sheet may name something other than the listed product. A listed title typed there is still that product.
  const description = named && !titles.includes(named) ? inBothLanguages({ ...translated(spec!), [spec!.locale]: named }) : product ? inBothLanguages(product.title) : named ?? '';
  return {
    currency: spec?.fields.targetPrice?.currency ?? (product?.currency as Currency | undefined) ?? 'USD', leadTimeDays: 30,
    items: description ? [{ description, quantity: spec?.fields.quantity ?? product?.moq ?? 1, unitPrice: 0 }] : undefined,
  };
}
const translated = (spec: NonNullable<Known['spec']>): LocalizedText => Object.fromEntries(Object.entries(spec.translations).flatMap(([l, v]) => (v.product ? [[l, v.product]] : [])));
