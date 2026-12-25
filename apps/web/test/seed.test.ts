import { hydrate, QueryClient } from '@tanstack/react-query';
import { expect, it } from 'vitest';
import { seedState } from '../src/components/buying/seed';

const KEY = ['order', '1'];

it('keeps a change that reached the browser after the server read its copy', () => {
  const browser = new QueryClient();
  const readAt = 1_000;
  browser.setQueryData(KEY, { city: 'Salem' }, { updatedAt: readAt + 50 });
  hydrate(browser, seedState([[KEY, { city: 'Portland' }]], readAt));
  expect(browser.getQueryData(KEY)).toEqual({ city: 'Salem' });
});

it('replaces what the browser had when the server read later', () => {
  const browser = new QueryClient();
  browser.setQueryData(KEY, { city: 'Portland' }, { updatedAt: 1_000 });
  hydrate(browser, seedState([[KEY, { city: 'Salem' }]], 2_000));
  expect(browser.getQueryData(KEY)).toEqual({ city: 'Salem' });
});
