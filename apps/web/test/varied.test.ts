import { describe, expect, it } from 'vitest';
import type { ProductCard } from '@zelo/shared';
import { photoOf, varied } from '../src/components/home/varied';

const product = (id: string, supplier: string, photo = id, en = id, zh = en) => ({ id, title: { en, zh }, image: { url: `https://img.test/${photo}?w=1200&h=1200` }, supplier: { id: supplier } }) as unknown as ProductCard;
const ids = (list: ProductCard[]) => list.map((p) => p.id);

describe('a varied row', () => {
  it('takes two from one supplier at most while others have something to show', () => {
    expect(ids(varied([product('a1', 'a'), product('a2', 'a'), product('a3', 'a'), product('b1', 'b'), product('c1', 'c')], 'en', 4))).toEqual(['a1', 'a2', 'b1', 'c1']);
  });
  it('fills up from the same supplier when there is nothing else, in the order given', () => {
    expect(ids(varied([product('a1', 'a'), product('a2', 'a'), product('a3', 'a'), product('b1', 'b')], 'en', 4))).toEqual(['a1', 'a2', 'a3', 'b1']);
  });
  it('never repeats a photograph or a name, even if the row stays short', () => {
    const list = [product('a1', 'a', 'cap'), product('b1', 'b', 'cap'), product('c1', 'c', 'tote-1', 'Canvas tote 1', '帆布托特包'), product('c2', 'c', 'tote-2', 'Canvas tote 2', '帆布托特包')];
    expect(ids(varied(list, 'zh', 4))).toEqual(['a1', 'c1']);
    expect(ids(varied(list, 'en', 4))).toEqual(['a1', 'c1', 'c2']);
  });
  it('leaves out photographs the page has shown, or puts them last when the row would be short', () => {
    const list = [product('a1', 'a'), product('b1', 'b'), product('c1', 'c')];
    const shown = new Set([photoOf('https://img.test/a1?w=300&h=300')]);
    expect(ids(varied(list, 'en', 2, shown))).toEqual(['b1', 'c1']);
    expect(ids(varied(list, 'en', 3, shown))).toEqual(['b1', 'c1', 'a1']);
  });
});
