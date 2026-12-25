import { expect, it } from 'vitest';
import { foreignTo, inTwoLanguages, translationOf } from '../src/index.js';

it('knows when one person already wrote it in both languages', () => {
  for (const t of ['Canvas tote bag / 帆布托特包', '帆布托特包/Canvas tote', '卡车帽，白配黑 / Trucker cap, white/black', 'Trucker cap, 3D and flat embroidery / 卡车帽，立体加平绣']) expect(inTwoLanguages(t), t).toBe(true);
  for (const t of ['Canvas tote', '帆布袋', 'Red / blue', '红色 / 蓝色', '10/20', 'FOB 宁波']) expect(inTwoLanguages(t), t).toBe(false);
});
it('asks for a translation only when the reader needs one', () => {
  expect(foreignTo('帆布袋，1500 克', 'en')).toBe('zh');
  expect(foreignTo('帆布袋，1500 克', 'zh')).toBeNull();
  expect(foreignTo('Canvas tote', 'zh')).toBe('en');
  expect(foreignTo('Canvas tote / 帆布袋', 'zh')).toBeNull();
  // Digits belong to no language.
  expect(foreignTo('#42', 'en')).toBeNull();
});
it('finds the translation of exact words, also of words that are names in the language this is written in', () => {
  const done = { text: '建造商', issues: null };
  const all = { zh: Object.fromEntries([['constructor', done], ['__proto__', done]]) };
  for (const w of ['constructor', '__proto__']) { expect(translationOf(all, 'zh', w), w).toEqual(done); expect(translationOf({ zh: {} }, 'zh', w), w).toBeUndefined(); }
  expect(translationOf(all, 'en', 'constructor')).toBeUndefined();
});
