import { expect, it } from 'vitest';
import { slugify } from '../src/core/ids.js';

it('makes a readable address, or falls back to a word for what it is', () => {
  const word = (text: string) => slugify(text, 'tote-bag', '3f074a');
  expect(word('Harbor canvas tote')).toBe('harbor-canvas-tote-3f074a');
  expect(word('Café à Paris')).toBe('cafe-a-paris-3f074a');
  expect(word('帆布托特包')).toBe('tote-bag-3f074a');
  expect(word('A4 帆布托特包 2025款')).toBe('tote-bag-3f074a');
  expect(word('Lihua 利华帽业')).toBe('lihua-3f074a');
  expect(word('T1')).toBe('t1-3f074a');
  expect(word('  ')).toBe('tote-bag-3f074a');
  expect(slugify('帽子', 'hat')).toMatch(/^hat-[0-9a-f]{6}$/);
});
