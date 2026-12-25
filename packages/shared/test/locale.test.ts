import { describe, expect, it } from 'vitest';
import { detectLocale, type Locale } from '../src/index.js';

const CASES: [string, Locale | null][] = [
  // Written in capitals, still English.
  ['PLEASE SEND 500 SAMPLES BY FRIDAY', 'en'], ['PLEASE CONFIRM THE PRICE', 'en'], ['YES', 'en'], ['THANKS', 'en'], ['I WANT 500', 'en'], ['OK THANKS', 'en'], ['HOW MUCH FOR 500 PCS FOB NINGBO?', 'en'],
  ['NO', 'en'], ['NEED T-SHIRTS', 'en'], ["DON'T SHIP YET", 'en'], ['PRICE?', 'en'],
  // Codes, units and style numbers alone are the same in every language.
  ['FOB', null], ['MOQ 500 PCS', null], ['SKU AB-1234', null], ['XL / XXL', null], ['AB1234, KXT-77', null], ['BLK NVY', null], ['USD 4.80', null], ['NO. 1234', null], ['OK', null], ['1,500 / 3,000 👍', null], ['', null],
  ['https://example.com/HELLO', null], ['SALES@EXAMPLE.COM', null],
  // The sentence decides, not the names in it.
  ['我要这个tote bag with zipper and leather handle', 'zh'], ['请报价 heavy duty canvas tote bag with inner pocket', 'zh'], ['这款TOTE BAG多少钱', 'zh'], ['Hello Kitty帆布袋', 'zh'], ['The North Face 同款多少钱一件', 'zh'],
  ['Please confirm 加厚帆布手提袋', 'en'], ['WE NEED 加厚帆布袋', 'en'], ['Can you make 帆布袋 in navy?', 'en'], ['你好 Li Wei, please send 500 samples by Friday', 'en'], ['Our supplier 张伟 will call you', 'en'],
  // Both languages in full: nobody who reads only English may be left with the Chinese half.
  ['价格可以接受。Please send the invoice to our office.', 'zh'],
  // As before.
  ['Hello, do you make canvas totes?', 'en'], ['你好', 'zh'], ['OK，没问题', 'zh'], ['MOQ是多少', 'zh'], ['3天', 'zh'], ['FOB宁波', 'zh'], ['We need 1,500 pcs (MOQ?)', 'en'], ['cotton 帆布', 'zh'],
];

describe('the language of a message', () => {
  it.each(CASES)('%s', (text, locale) => { expect(detectLocale(text)).toBe(locale); });
});
