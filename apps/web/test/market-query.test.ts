import { expect, it } from 'vitest';
import { activeFilters, apiQuery, change, looksLikeRequest, readProductParams } from '../src/components/market/query';

it('keeps what the API accepts and drops damaged or default parts of a link', () => {
  expect(readProductParams({ q: ' tote ', mode: 'wholesale', quantity: '500', minPrice: 'cheap', sort: 'relevance', page: '1', verified: 'false', readyToShip: 'true', utm: 'x', country: ['CN', 'US'] }))
    .toEqual({ q: 'tote', mode: 'wholesale', quantity: '500', readyToShip: 'true', country: 'CN' });
  expect(readProductParams({ currency: 'EUR' })).toEqual({});
  expect(readProductParams({ currency: 'EUR', maxPrice: '5' })).toEqual({ currency: 'EUR', maxPrice: '5' });
});
it('goes back to page one unless the page itself changes', () => {
  expect(change({ q: 'cap', page: '3' }, { country: 'CN' })).toEqual({ q: 'cap', country: 'CN' });
  expect(change({ q: 'cap', page: '3' }, { page: 4 })).toEqual({ q: 'cap', page: '4' });
  expect(change({ q: 'cap', page: '2' }, { page: 1 })).toEqual({ q: 'cap' });
});
it('takes both prices and their currency off together', () => {
  const price = activeFilters({ minPrice: '2', maxPrice: '5', currency: 'CNY', verified: 'true' }).find((f) => f.id === 'price');
  expect(price?.without).toEqual({ verified: 'true' });
});
it('never sends the typed sentence as a filter', () => {
  expect(apiQuery({ q: 'cap', asked: '500 caps please' }, 'custom')).toBe('?q=cap&mode=custom');
});
it.each([['canvas totes, 500 pieces, under $5', true], ['帆布托特包，500件，20天内交货', true], ['500件帆布包', true], ['leather bag', false], ['帆布托特包', false], ['500', false], ['', false]])('%s reads as a request: %s', (q, yes) => expect(looksLikeRequest(q)).toBe(yes));
