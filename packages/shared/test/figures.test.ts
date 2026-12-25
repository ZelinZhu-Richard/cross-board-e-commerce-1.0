import { describe, expect, it } from 'vitest';
import { checkFigures, extractFigures } from '../src/figures.js';
import type { Locale } from '../src/locale.js';

/** [text, locale, expected keys in order] */
const EXTRACT: [string, Locale, string[]][] = [
  // Chinese numerals and mixed forms
  ['1.5万', 'zh', ['number:15000']],
  ['1万5', 'zh', ['number:15000']],
  ['1万5千件', 'zh', ['number:15000']],
  ['三千五', 'zh', ['number:3500']],
  ['三千五百双', 'zh', ['number:3500']],
  ['两百', 'zh', ['number:200']],
  ['两百五', 'zh', ['number:250']],
  ['一百零五个', 'zh', ['number:105']],
  ['一千零五十', 'zh', ['number:1050']],
  ['一万两千件', 'zh', ['number:12000']],
  ['两亿', 'zh', ['number:200000000']],
  ['1.2亿', 'zh', ['number:120000000']],
  ['三百万', 'zh', ['number:3000000']],
  ['一点五万', 'zh', ['number:15000']],
  ['二十五个', 'zh', ['number:25']],
  ['十个', 'zh', ['number:10']],
  ['10来个', 'zh', ['number:10']],
  ['一打', 'zh', ['number:12']],
  ['3打', 'zh', ['number:36']],
  ['一半', 'zh', ['number:0.5']],
  ['两三百件', 'zh', ['number:200', 'number:300']],
  ['十七八个', 'zh', ['number:17', 'number:18']],
  ['10w件', 'zh', ['number:100000']],
  ['１５，０００件', 'zh', ['number:15000']],
  ['５００件', 'zh', ['number:500']],
  ['叁仟伍佰元', 'zh', ['money:CNY:3500']],
  ['3-5万件', 'zh', ['number:30000', 'number:50000']],
  ['5000-1万件', 'zh', ['number:5000', 'number:10000']],
  ['一百一个', 'zh', ['number:100', 'number:1']],
  // English numbers
  ['15k', 'en', ['number:15000']],
  ['1.5 million', 'en', ['number:1500000']],
  ['two hundred', 'en', ['number:200']],
  ['two hundred and fifty pieces', 'en', ['number:250']],
  ['twenty-five', 'en', ['number:25']],
  ['two thousand five hundred', 'en', ['number:2500']],
  ['a dozen', 'en', ['number:12']],
  ['half a dozen', 'en', ['number:6']],
  ['3 dozen', 'en', ['number:36']],
  ['half', 'en', ['number:0.5']],
  ['a hundred', 'en', ['number:100']],
  ['15,000 pcs', 'en', ['number:15000']],
  ['1,234.50', 'en', ['number:1234.5']],
  ['one third', 'en', ['number:1/3']],
  ['5 1/2 inches', 'en', ['measure:inch:5.5']],
  ['two and a half months', 'en', ['measure:month:2.5']],
  ['3-5k pcs', 'en', ['number:3000', 'number:5000']],
  // Money
  ['¥35', 'zh', ['money:CNY:35']],
  ['￥35', 'zh', ['money:CNY:35']],
  ['RMB 35', 'en', ['money:CNY:35']],
  ['35元', 'zh', ['money:CNY:35']],
  ['3块5', 'zh', ['money:CNY:3.5']],
  ['三块五一个', 'zh', ['money:CNY:3.5', 'number:1']],
  ['3块5毛', 'zh', ['money:CNY:3.5']],
  ['10块3个', 'zh', ['money:CNY:10', 'number:3']],
  ['5毛钱', 'zh', ['money:CNY:0.5']],
  ['两块半', 'zh', ['money:CNY:2.5']],
  ['5美金', 'zh', ['money:USD:5']],
  ['US$3.50', 'en', ['money:USD:3.5']],
  ['50 cents', 'en', ['money:USD:0.5']],
  ['€12', 'en', ['money:EUR:12']],
  ['$3-5', 'en', ['money:USD:3', 'money:USD:5']],
  ['30-35元', 'zh', ['money:CNY:30', 'money:CNY:35']],
  ['1.5万美金', 'zh', ['money:USD:15000']],
  ['$1.5m', 'en', ['money:USD:1500000']],
  ['$35 AUD', 'en', ['money:AUD:35']],
  // Percent
  ['八折', 'zh', ['percent:20']],
  ['8.5折', 'zh', ['percent:15']],
  ['八五折', 'zh', ['percent:15']],
  ['85折', 'zh', ['percent:15']],
  ['20% off', 'en', ['percent:20']],
  ['三成', 'zh', ['percent:30']],
  ['百分之三十', 'zh', ['percent:30']],
  ['百分之二点五', 'zh', ['percent:2.5']],
  ['3个点', 'zh', ['percent:3']],
  ['half price', 'en', ['percent:50']],
  ['30％', 'zh', ['percent:30']],
  // Measures
  ['42厘米', 'zh', ['measure:cm:42']],
  ['42公分', 'zh', ['measure:cm:42']],
  ['42 cm', 'en', ['measure:cm:42']],
  ['28寸', 'zh', ['measure:inch:28']],
  ['12"', 'en', ['measure:inch:12']],
  ['10斤', 'zh', ['measure:kg:5']],
  ['10 jin', 'en', ['measure:kg:5']],
  ['220克/平方米', 'zh', ['measure:gsm:220']],
  ['220 g/m²', 'en', ['measure:gsm:220']],
  ['克重220克', 'zh', ['measure:gsm:220']],
  ['12安帆布', 'zh', ['measure:oz:12']],
  ['20升', 'zh', ['measure:l:20']],
  ['两周', 'zh', ['measure:week:2']],
  ['3个月', 'zh', ['measure:month:3']],
  ['半个月', 'zh', ['measure:month:0.5']],
  ['两个半月', 'zh', ['measure:month:2.5']],
  ['一个半小时', 'zh', ['measure:hour:1.5']],
  ['30-35天', 'zh', ['measure:day:30', 'measure:day:35']],
  ['30 to 35 days', 'en', ['measure:day:30', 'measure:day:35']],
  ['两三天', 'zh', ['measure:day:2', 'measure:day:3']],
  ['15个工作日', 'zh', ['measure:workday:15']],
  ['30x20x15cm', 'en', ['measure:cm:30x20x15']],
  ['30*20*15厘米', 'zh', ['measure:cm:30x20x15']],
  ['30 × 20 × 15 cm', 'en', ['measure:cm:30x20x15']],
  ['30cm x 20cm x 15cm', 'en', ['measure:cm:30x20x15']],
  ['12" x 8" x 4"', 'en', ['measure:inch:12x8x4']],
  ['长30宽20高15厘米', 'zh', ['measure:cm:30x20x15']],
  ['L30 x W20 x H15 cm', 'en', ['measure:cm:30x20x15']],
  // Dates
  ['3月15日', 'zh', ['date:03-15']],
  ['三月十五号', 'zh', ['date:03-15']],
  ['March 15', 'en', ['date:03-15']],
  ['Mar 15th', 'en', ['date:03-15']],
  ['15 March 2027', 'en', ['date:2027-03-15']],
  ['2027-03-15', 'en', ['date:2027-03-15']],
  ['2027年3月15日', 'zh', ['date:2027-03-15']],
  ['15/03', 'en', ['date:03-15']],
  ['3月15日到20日', 'zh', ['date:03-15', 'date:03-20']],
  ['March 15-20', 'en', ['date:03-15', 'date:03-20']],
  ['下周三', 'zh', ['date:W3']],
  ['每周五千件', 'zh', ['number:5000']],
  ['下午3点半', 'zh', ['date:T15:30']],
  ['3:30pm', 'en', ['date:T15:30']],
  // Codes, sizes, splits
  ['BP-2201', 'en', ['code:BP-2201']],
  ['600D', 'en', ['code:600D']],
  ['YKK #5', 'en', ['code:YKK', 'number:5']],
  ['SBS', 'en', ['code:SBS']],
  ['Pantone 19-4052 TCX', 'en', ['code:PANTONE19-4052TCX']],
  ['潘通19-4052TCX', 'zh', ['code:PANTONE19-4052TCX']],
  ['AQL 2.5', 'en', ['code:AQL2.5']],
  ['ISO 9001', 'en', ['code:ISO9001']],
  ['EU 42', 'en', ['code:EU42']],
  ['欧码42', 'zh', ['code:EU42']],
  ['XXL', 'en', ['code:2XL']],
  ['30/70', 'en', ['number:30/70']],
  ['三七开', 'zh', ['number:30/70']],
  ['MOQ500', 'en', ['number:500']],
  ['500pcs', 'en', ['number:500']],
];

/** Nothing here is a quantity. */
const NOT_FIGURES: [string, Locale][] = [
  ['一下', 'zh'], ['一起', 'zh'], ['一般', 'zh'], ['第一', 'zh'], ['万一', 'zh'], ['一定', 'zh'], ['千万别', 'zh'],
  ['十分感谢', 'zh'], ['五金件', 'zh'], ['百搭款', 'zh'], ['千鸟格帽子', 'zh'], ['万向轮', 'zh'], ['统一颜色', 'zh'], ['二维码', 'zh'],
  ['便宜一点', 'zh'], ['几百个', 'zh'], ['三明治网布', 'zh'], ['乱七八糟', 'zh'], ['唯一的问题', 'zh'], ['稍等一会儿', 'zh'],
  ['one of', 'en'], ['first', 'en'], ['this one', 'en'], ['which one do you prefer?', 'en'], ['a few hundred', 'en'],
  ['someone will often attend', 'en'], ['You may march on', 'en'], ['T-shirt', 'en'], ['', 'en'], ['😀👍', 'zh'],
];

/** [Chinese, English]: right translations. Checked in both directions. */
const SAME: [string, string][] = [
  ['1万件', '10,000 pieces'],
  ['1万5千双', '15k pairs'],
  ['八折', '20% off'],
  ['三成定金', '30% deposit'],
  ['10斤', '10 jin'],
  ['10斤', '5 kg'],
  ['付一半', 'pay half'],
  ['先付一半定金', 'Pay a 50% deposit first'],
  ['这两款都可以', 'Both of these styles work'],
  ['请看一下这个样品', 'Please take a look at this sample'],
  ['我们一起确认一下，万一有问题第一时间告诉您', "Let's confirm together; if there is any problem we will tell you first"],
  ['寄一个样品', 'send a sample'],
  ['寄个样品', 'send 1 sample'],
  ['第二批货', 'the second batch'],
  ['三合一背包', '3-in-1 backpack'],
  ['五金要YKK的', 'The hardware must be YKK'],
  ['这款帆布包最低起订量500个，单价35元，交期30-35天。', 'The MOQ for this canvas bag is 500 pcs, unit price ¥35, lead time 30 to 35 days.'],
  ['付款方式三七开，定金30%，发货前付尾款70%。', 'Payment is 30/70: 30% deposit and 70% balance before shipment.'],
  ['付款三七开', '30% deposit, 70% balance'],
  ['尺寸30x20x15cm，用600D牛津布，YKK 5号拉链。', 'Size is 30 x 20 x 15 cm, 600D Oxford fabric, YKK #5 zipper.'],
  ['长30cm，宽20cm，高15cm', '30 cm long, 20 cm wide and 15 cm high'],
  ['长30宽20高15厘米', '30 cm long, 20 cm wide and 15 cm high'],
  ['棒球帽帽围58厘米，帽檐7厘米，刺绣高度5.5厘米。', 'The baseball cap has a 58 cm circumference, a 7 cm brim and 5.5 cm embroidery height.'],
  ['渔夫帽一打起批，每个2.8美金。', 'Bucket hats start at a dozen, $2.80 each.'],
  ['220克纯棉T恤，M码200件，L码300件，XL码100件。', '220 gsm cotton T-shirts: 200 pcs in M, 300 pcs in L, 100 pcs in XL.'],
  ['衬衫用40支纯棉，克重120克。', 'The shirts use 40s cotton, 120 gsm.'],
  ['衬衫3块5一件加工费，下单1000件以上打九折。', 'Shirt processing is ¥3.5 per piece, and orders above 1,000 pcs get 10% off.'],
  ['运动鞋尺码38-44码，每码50双。', 'The sneakers come in sizes 38-44, 50 pairs per size.'],
  ['鞋子欧码42有货，大概还有两百双。', 'EU 42 is in stock, about 200 pairs left.'],
  ['3月15日前出货，大约需要两个半月。', 'Ship before March 15; it takes about two and a half months.'],
  ['2027年3月15日之前到货', 'Must arrive before 2027-03-15'],
  ['下周三下午3点开会', 'Meeting next Wednesday at 3pm'],
  ['验货标准AQL 2.5，工厂有ISO 9001认证。', 'Inspection is at AQL 2.5 and the factory is ISO 9001 certified.'],
  ['颜色用Pantone 19-4052 TCX', 'Use Pantone 19-4052 TCX for the colour'],
  ['款号BP-2201和BP-2202各300个', '300 each of BP-2201 and BP-2202'],
  ['28寸行李箱，重4.5公斤', '28-inch suitcase, weighs 4.5 kg'],
  ['12安帆布，袋子容量20升', '12 oz canvas, bag capacity 20L'],
  ['半个月内可以交货', 'We can deliver within half a month'],
  ['样品费200元，大货下单后退还。', 'The sample fee is 200 yuan, refunded after the bulk order.'],
  ['十个工作日左右', 'around ten working days'],
  ['一周内回复', 'reply within a week'],
  ['最多便宜5个点', 'We can go down by 5% at most'],
  ['每个月产能8万双', 'Capacity is 80,000 pairs per month'],
  ['¥35/公斤', '¥35 per kg'],
  ['每公斤35元', '¥35/kg'],
  ['35元一斤', '35 yuan per jin'],
  ['价格是30到35块', 'The price is 30 to 35 RMB'],
  ['两三天就能打样', 'Sampling takes two or three days'],
  ['不良率千分之三', 'The defect rate is 0.3%'],
  ['三分之二的货已经做好', 'Two thirds of the goods are finished'],
  ['7-8折', '20-30% off'].reverse() as [string, string],
  ['四面弹面料，双色印花', '4-way stretch fabric, two-tone print'],
  ['涨到了1.2万美元', 'It went up to $12,000'],
  ['第三季度', 'Q3'],
  ['链接 https://example.com/p/2201?x=5 请看', 'See https://example.com/p/2201?x=5 please'],
  ['1、单价35元\n2、交期30天', '1. Unit price ¥35\n2. Lead time 30 days'],
  ['3XL加2元', 'Add ¥2 for XXXL'],
  ['千万别用错面料，一定要跟样品一样', 'Do not use the wrong fabric; it must match the sample'],
  ['每周五千件', '5,000 pcs per week'],
  ['水温不超过30度', 'Water temperature up to 30°C'],
];

/** [source, source locale, target, target locale, keys missing, keys unexpected] */
const WRONG: [string, Locale, string, Locale, string[], string[]][] = [
  ['1.5万件', 'zh', '1,500 pieces', 'en', ['number:15000'], ['number:1500']],
  ['1万5', 'zh', '10,005', 'en', ['number:15000'], ['number:10005']],
  ['三千五', 'zh', '3,005', 'en', ['number:3500'], ['number:3005']],
  ['八折', 'zh', '80% off', 'en', ['percent:20'], ['percent:80']],
  ['20% off', 'en', '二折', 'zh', ['percent:20'], ['percent:80']],
  ['42厘米', 'zh', '42 inches', 'en', ['measure:cm:42'], ['measure:inch:42']],
  ['25.4 cm', 'en', '10英寸', 'zh', ['measure:cm:25.4'], ['measure:inch:10']],
  ['¥35', 'zh', '$35', 'en', ['money:CNY:35'], ['money:USD:35']],
  ['¥35', 'zh', '$4.90', 'en', ['money:CNY:35'], ['money:USD:4.9']],
  ['35元', 'zh', '35 pcs', 'en', ['money:CNY:35'], ['number:35']],
  ['10斤', 'zh', '10 kg', 'en', ['measure:kg:5'], ['measure:kg:10']],
  ['35元/斤', 'zh', '¥35/kg', 'en', ['measure:per:jin'], ['measure:per:kg']],
  ['30美元一打', 'zh', '$30 per piece', 'en', ['number:12'], []],
  ['30-35天', 'zh', '30 days', 'en', ['measure:day:35'], []],
  ['30-35天', 'zh', '30 to 45 days', 'en', ['measure:day:35'], ['measure:day:45']],
  ['two weeks', 'en', '两天', 'zh', ['measure:week:2'], ['measure:day:2']],
  ['15个工作日', 'zh', '15 days', 'en', ['measure:workday:15'], ['measure:day:15']],
  ['两个月', 'zh', 'a month', 'en', ['measure:month:2'], []],
  ['半年', 'zh', '6 months', 'en', ['measure:year:0.5'], ['measure:month:6']],
  ['30x20x15cm', 'en', '20x30x15厘米', 'zh', ['measure:cm:30x20x15'], ['measure:cm:20x30x15']],
  ['30x20x15cm', 'en', '30x20x15', 'zh', ['measure:cm:30x20x15'], ['number:30x20x15']],
  ['3月15日', 'zh', 'March 5', 'en', ['date:03-15'], ['date:03-05']],
  ['3月15日', 'zh', 'March 15, 2027', 'en', ['date:03-15'], ['date:2027-03-15']],
  ['03/04', 'en', '4月3日', 'zh', ['date:3/4?'], ['date:04-03']],
  ['下周三', 'zh', 'next Tuesday', 'en', ['date:W3'], ['date:W2']],
  ['15号前发货', 'zh', 'Ship before the 20th', 'en', ['date:xx-15'], ['date:xx-20']],
  ['下午3点', 'zh', '3am', 'en', ['date:T15:00'], ['date:T03:00']],
  ['BP-2201', 'en', 'BP-2210', 'zh', ['code:BP-2201'], ['code:BP-2210']],
  ['600D polyester', 'en', '900D涤纶', 'zh', ['code:600D'], ['code:900D']],
  ['EU 42', 'en', '美码42', 'zh', ['code:EU42'], ['code:US42']],
  ['AQL 2.5', 'en', 'AQL 4.0', 'zh', ['code:AQL2.5'], ['code:AQL4']],
  ['YKK zipper', 'en', 'SBS拉链', 'zh', ['code:YKK'], ['code:SBS']],
  ['30/70', 'en', '七三开', 'zh', ['number:30/70'], ['number:70/30']],
  ['三七开', 'zh', '40% deposit, 60% balance', 'en', ['number:30/70'], ['percent:40', 'percent:60']],
  ['一个', 'zh', 'two pieces', 'en', [], ['number:2']],
  ['Send 3 samples', 'en', '寄一个样品', 'zh', ['number:3'], []],
  ['第三批', 'zh', 'the second batch', 'en', ['number:3'], ['number:2']],
  ['The MOQ is 500 pcs at $3.20, 30% deposit.', 'en', '起订量500件，单价2.3美元，定金30%。', 'zh', ['money:USD:3.2'], ['money:USD:2.3']],
  ['Black 500, white 500', 'en', '黑色和白色500件', 'zh', ['number:500'], []],
  ['棒球帽每顶12块5，起订量300顶。', 'zh', 'Baseball caps are ¥12.50 each.', 'en', ['number:300'], []],
  ['这款鞋交期45天', 'zh', 'Lead time for these shoes is 45 days, MOQ 200 pairs', 'en', [], ['number:200']],
  ['Shirts: 220 gsm, 15,000 pcs', 'en', '衬衫：200克/平方米，15000件', 'zh', ['measure:gsm:220'], ['measure:gsm:200']],
  ['加一块钱', 'zh', 'add a bit', 'en', ['money:CNY:1'], []],
  ['12345678901234567890', 'en', '12345678901234567891', 'zh', ['number:12345678901234567890'], ['number:12345678901234567891']],
];

const other = (locale: Locale): Locale => (locale === 'zh' ? 'en' : 'zh');

describe('extractFigures', () => {
  it.each(EXTRACT)('%s (%s)', (text, locale, keys) => {
    const figures = extractFigures(text, locale);
    expect(figures.map((f) => f.key)).toEqual(keys);
  });

  it.each(NOT_FIGURES)('finds no quantity in "%s" (%s)', (text, locale) => {
    expect(extractFigures(text, locale)).toEqual([]);
  });

  it('indexes the original string exactly', () => {
    const texts = [
      ...EXTRACT.map(([t, l]) => [t, l] as const),
      ...SAME.flatMap(([a, b]) => [[a, 'zh'], [b, 'en']] as const),
      ...WRONG.flatMap(([a, la, b, lb]) => [[a, la], [b, lb]] as const),
      ['您好👋！单价￥３５，1万5千件，交期３０－３５天。', 'zh'] as const,
    ];
    for (const [text, locale] of texts) {
      for (const f of extractFigures(text, locale)) {
        expect(f.raw).toBe(text.slice(f.start, f.end));
        expect(f.raw.length).toBeGreaterThan(0);
        expect(f.raw).toBe(f.raw.trim());
        expect(f.key.startsWith(`${f.kind}:`)).toBe(true);
      }
    }
  });

  it.each([
    ['1.5万件', 'zh', '15,000'],
    ['35元', 'zh', 'CN¥35'],
    ['42厘米', 'zh', '42 cm'],
    ['八折', 'zh', '20% off'],
    ['30x20x15cm', 'en', '30 × 20 × 15 cm'],
    ['US$1,200.50', 'en', '$1,200.5'],
    ['1个月', 'zh', '1 month'],
    ['3月15日', 'zh', '03-15'],
  ] as [string, Locale, string][])('displays %s as a short normalised form', (text, locale, display) => {
    expect(extractFigures(text, locale)[0]?.display).toBe(display);
  });
});

describe('checkFigures', () => {
  it.each(SAME)('accepts %s = %s', (zh, en) => {
    // One row is written English first, to exercise a discount range.
    const [a, b]: [Locale, Locale] = /^[\x20-\x7e]+$/.test(zh) ? ['en', 'zh'] : ['zh', 'en'];
    const forward = checkFigures(zh, a, en, b);
    expect({ missing: forward.missing, unexpected: forward.unexpected }).toEqual({ missing: [], unexpected: [] });
    expect(forward.ok).toBe(true);
    expect(checkFigures(en, b, zh, a).ok).toBe(true);
  });

  it.each(WRONG)('flags %s (%s) -> %s (%s)', (source, from, target, to, missing, unexpected) => {
    const result = checkFigures(source, from, target, to);
    expect(result.ok).toBe(false);
    expect(result.missing.map((f) => f.key)).toEqual(missing);
    expect(result.unexpected.map((f) => f.key)).toEqual(unexpected);
    expect(checkFigures(target, to, source, from).ok).toBe(false);
  });

  it('accepts any text against itself', () => {
    for (const [text, locale] of EXTRACT) {
      expect(checkFigures(text, locale, text, other(locale)).missing.filter((f) => !/[wW"/]/.test(f.raw))).toEqual([]);
    }
  });

  it('returns the pairs it matched', () => {
    const { pairs } = checkFigures('500个，35元', 'zh', '¥35, 500 pcs', 'en');
    expect(pairs.map((p) => [p.source.raw, p.target.raw])).toEqual([['500', '500'], ['35元', '¥35']]);
  });
});

describe('speed', () => {
  const chat = 'MOQ 1.5万件，单价35.5元，尺寸30x20x15cm，3月15日前交货，30-35天，定金30%。BP-2201 two hundred and fifty pcs at $3.50. ';
  const inputs: [string, string][] = [
    ['dense chat', chat],
    ['digits', '1'],
    ['digit groups', '1,234,'],
    ['ranges', '30-'],
    ['Chinese digits', '一'],
    ['Chinese units', '千万亿百'],
    ['Chinese mixed', '三千五1万'],
    ['dots', 'a.a1-'],
    ['spaces', '1 '],
    ['only spaces', ' '],
    ['number words', 'two hundred and '],
    ['quotes', '1"'],
    ['slashes', '1/2/'],
    ['letters', 'a'],
    ['email-like', 'a1.b2.'],
    ['x', '1x'],
  ];
  it.each(inputs)('stays fast on 5,000 characters of %s', (_name, seed) => {
    const text = seed.repeat(Math.ceil(5000 / seed.length)).slice(0, 5000);
    for (let n = 0; n < 5; n++) extractFigures(text, 'zh');
    const times: number[] = [];
    for (let n = 0; n < 5; n++) {
      const start = performance.now();
      extractFigures(text, n % 2 ? 'zh' : 'en');
      times.push(performance.now() - start);
    }
    expect(Math.min(...times)).toBeLessThan(20);
  });
});
