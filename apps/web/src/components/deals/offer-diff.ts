import type { QuoteBody, QuoteRevisionView } from '@zelo/shared';

type Item = QuoteBody['items'][number];
type Fee = QuoteBody['fees'][number];
/** `now` is null for something that was taken out, `was` for something new. Without an earlier offer nothing is either. */
export interface Pair<T> { now: T | null; was: T | null }

/** Matches each row with the row it came from: the same words first, wherever it stands now, then whatever is left, in order. */
function pairs<T>(now: T[], before: T[] | undefined, ...same: ((a: T, b: T) => boolean)[]): Pair<T>[] {
  const left = [...(before ?? [])];
  const found = new Map<T, T>();
  for (const alike of same) for (const n of now) {
    const at = found.has(n) ? -1 : left.findIndex((b) => alike(n, b));
    if (at >= 0) found.set(n, left.splice(at, 1)[0]!);
  }
  return [...now.map((n) => ({ now: n, was: found.get(n) ?? null })), ...left.map((was) => ({ now: null, was }))];
}

/** Everything that is different between two offers, field by field. A person agrees to the newer one, so nothing may change unmarked. */
export function compareOffers(r: QuoteRevisionView, before: QuoteRevisionView | undefined) {
  const differs = (...keys: (keyof QuoteRevisionView)[]) => !!before && keys.some((k) => JSON.stringify(before[k] ?? null) !== JSON.stringify(r[k] ?? null));
  const currency = differs('currency');
  return {
    currency,
    items: pairs<Item>(r.items, before?.items, (a, b) => a.description === b.description, () => true),
    fees: pairs<Fee>(r.fees, before?.fees, (a, b) => a.kind === b.kind && a.label === b.label, (a, b) => a.kind === b.kind),
    // In another currency the same number is another price.
    shipping: differs('shippingCost') || (currency && (r.shippingCost > 0 || before!.shippingCost > 0)),
    total: differs('total') || currency,
    leadTime: differs('leadTimeDays', 'leadTimeFrom'),
    delivery: differs('incoterm', 'incotermPlace'),
    milestones: differs('milestones'),
    validUntil: differs('validUntil'),
    note: differs('note'),
    specVersion: differs('specVersion'),
    designs: pairs<string>(r.designVersionIds, before?.designVersionIds, (a, b) => a === b),
  };
}
