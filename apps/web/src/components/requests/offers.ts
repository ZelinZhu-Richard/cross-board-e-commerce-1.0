import type { QuoteRevisionView, QuoteView, RfqDetail } from '@zelo/shared';

export type Response = RfqDetail['responses'][number];
export interface Offer { quote: QuoteView; asked: QuoteRevisionView; counter: QuoteRevisionView | null; live: boolean }

/**
 * What the supplier is asking. A buyer's own counteroffer is shown beside it, never as the supplier's
 * price. An accepted quote speaks with the version that was accepted, whoever wrote it.
 */
export function offerOf(quote: QuoteView | null): Offer | null {
  if (!quote) return null;
  const accepted = quote.status === 'ACCEPTED' ? quote.revisions.find((r) => r.version === quote.acceptedVersion) : undefined;
  const asked = accepted ?? quote.revisions.find((r) => r.proposedBy === 'SUPPLIER');
  if (!asked) return null;
  const latest = quote.revisions[0]!;
  return { quote, asked, counter: !accepted && latest.proposedBy === 'BUYER' ? latest : null, live: quote.status === 'OPEN' || quote.status === 'ACCEPTED' };
}

export interface Compared { response: Response; offer: Offer | null; lowest: boolean }
/**
 * Accepted first, then offers still open, then closed ones, then suppliers without an offer.
 * The lowest total is only named among open offers in one currency: across currencies there is no exact answer.
 */
export function compareOffers(responses: Response[]): { rows: Compared[]; currencies: number; offers: number } {
  const all = responses.map((response) => ({ response, offer: offerOf(response.quote) }));
  const live = all.flatMap((x) => (x.offer?.live ? [x.offer.asked] : []));
  const currencies = new Set(live.map((r) => r.currency)).size;
  const totals = live.map((r) => r.total);
  const min = currencies === 1 && live.length > 1 && Math.max(...totals) > Math.min(...totals) ? Math.min(...totals) : null;
  const rank = (o: Offer | null, replied: boolean) => (o?.quote.status === 'ACCEPTED' ? 0 : o?.live ? 1 : o ? 2 : replied ? 3 : 4);
  const rows = all
    .map((x) => ({ ...x, lowest: min !== null && !!x.offer?.live && x.offer.asked.total === min }))
    .sort((a, b) => rank(a.offer, a.response.replied) - rank(b.offer, b.response.replied) || (currencies === 1 && a.offer?.live && b.offer?.live ? a.offer.asked.total - b.offer.asked.total : 0));
  return { rows, currencies, offers: live.length };
}
