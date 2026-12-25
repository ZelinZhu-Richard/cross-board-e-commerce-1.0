import { describe, expect, it } from 'vitest';
import { GLOSSARY, GLOSSARY_VERSION, findGlossaryTerms } from '../src/glossary.js';

const ids = (text: string, limit?: number): string[] => findGlossaryTerms(text, limit).map((term) => term.id);
const byZh = (zh: string) => GLOSSARY.find((term) => term.zh === zh);
const HAN = /\p{Script=Han}/u;

describe('glossary data', () => {
  it('has a version and at least 150 terms with unique ids', () => {
    expect(GLOSSARY_VERSION).toMatch(/\S/);
    expect(GLOSSARY.length).toBeGreaterThanOrEqual(150);
    expect(new Set(GLOSSARY.map((term) => term.id)).size).toBe(GLOSSARY.length);
  });

  it('covers every domain', () => {
    expect([...new Set(GLOSSARY.map((term) => term.domain))].sort()).toEqual(
      ['bags', 'decoration', 'fabric', 'hats', 'logistics', 'packaging', 'payment', 'quality', 'shirts', 'shoes', 'trade'],
    );
  });

  it('gives each surface form to one term only', () => {
    const owners = new Map<string, string>();
    const clashes: string[] = [];
    for (const term of GLOSSARY) {
      // en and zh may be equal inside one term (FOB).
      const forms = new Set([term.en, term.zh, ...(term.enAliases ?? []), ...(term.zhAliases ?? [])].map((s) => s.toLowerCase()));
      for (const form of forms) {
        const owner = owners.get(form);
        if (owner) clashes.push(`${form}: ${owner} / ${term.id}`);
        owners.set(form, term.id);
      }
    }
    expect(clashes).toEqual([]);
  });

  it.each(GLOSSARY.map((term) => [term.id, term] as const))('%s is well formed', (id, term) => {
    expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    for (const en of [term.en, ...(term.enAliases ?? [])]) expect(en).not.toMatch(HAN);
    for (const zh of term.zhAliases ?? []) expect(zh).toMatch(HAN);
    expect(term.note_en).toMatch(/^[A-Z0-9].*\.$/);
    expect(term.note_en.match(/[.!?](\s|$)/g)).toHaveLength(1);
    expect(term.note_zh).toMatch(HAN);
    expect(term.note_zh.match(/[。！？]/g)).toHaveLength(1);
    expect(term.note_zh.endsWith('。')).toBe(true);
  });

  it.each(GLOSSARY.map((term) => [term.id, term] as const))('%s is found by every one of its forms', (id, term) => {
    for (const form of [term.en, term.zh, ...(term.enAliases ?? []), ...(term.zhAliases ?? [])]) {
      expect(ids(form), form).toEqual([id]);
    }
  });

  it('contains the terms factories use every day', () => {
    const required = [
      '打样', '大货', '交期', '起订量', '开模费', '版费', '尾款', '定金', '色卡', '克重', '帆布', '织唛', '洗水唛', '烫画', '丝印',
      '刺绣', '压胶', 'YKK拉链', '验货', 'AQL', '甩货', '走柜', '拼柜', '含税', '不含税', 'FOB', 'EXW', 'DDP', '楦头', '大底', '中底',
      '帽檐', '帽围', '可调节扣', '做货', '打版', '起步价', '现货', '期货', '尾货', '色差', '缩水',
    ];
    expect(required.filter((zh) => !byZh(zh))).toEqual([]);
  });

  it('does not translate the common traps literally', () => {
    expect(byZh('大货')?.en).toBe('bulk production');
    expect(byZh('期货')?.en).not.toMatch(/futures/i);
    expect(byZh('水单')?.en).not.toMatch(/water/i);
  });

  it('names the shape of a cap, bag, shirt or shoe the way a factory does, not word by word', () => {
    // Structured as in "stiff", not as in "structured data".
    expect(GLOSSARY.filter((term) => JSON.stringify([term.zh, term.zhAliases]).includes('结构'))).toEqual([]);
    const zhOf = (text: string) => findGlossaryTerms(text).map((term) => term.zh).sort();
    expect(zhOf('structured flat-brim cap')).toEqual(['平檐', '定型'].sort());
    expect(zhOf('Unstructured dad hat with a curved brim')).toEqual(['弯檐', '无定型', '软顶帽'].sort());
    expect(zhOf('structured cap')).toEqual(['定型帽']);
    expect(zhOf('A structured satchel with piping and a 12 cm gusset')).toEqual(['侧围', '嵌线', '定型'].sort());
    expect(zhOf('Heavyweight crew neck, drop shoulder, slim fit')).toEqual(['修身版', '圆领', '落肩', '重磅'].sort());
    expect(zhOf('Low-top slip-ons with a wide toe box, true to size')).toEqual(['一脚蹬', '低帮', '正码', '鞋头'].sort());
    expect(ids('定型平檐帽')).toEqual(expect.arrayContaining(['structured', 'flat-brim']));
    // The same two characters also say that a design is final, or that cloth was heat-set.
    expect(ids('款式定型以后我们再开模')).not.toContain('structured');
  });

  it('states correct canvas ounce conversions', () => {
    const gsm = (oz: number): number => (oz * 28.349523125) / 0.83612736;
    const note = byZh('帆布')!.note_en;
    for (const oz of [8, 12, 16]) {
      const stated = Number(new RegExp(`${oz} oz (?:is )?about (\\d+)`).exec(note)?.[1]);
      expect(Math.abs(stated - gsm(oz))).toBeLessThan(2);
    }
  });
});

describe('findGlossaryTerms', () => {
  it('finds terms in a real Chinese message', () => {
    expect(ids('打样要3天，大货交期25天，起订量每色100个，30%定金，验货后付尾款').sort()).toEqual(
      ['balance-payment', 'bulk-production', 'deposit', 'inspection', 'lead-time', 'moq', 'sampling'],
    );
  });

  it('finds terms in a real English message', () => {
    expect(ids('What is your MOQ and lead time for a canvas tote bag with a woven label, FOB Ningbo?').sort()).toEqual(
      ['canvas', 'fob', 'lead-time', 'moq', 'tote-bag', 'woven-label'],
    );
  });

  it('prefers the longest match and does not return the shorter term inside it', () => {
    expect(ids('这个价格不含税')).toEqual(['tax-excluded']);
    expect(ids('YKK拉链')).toEqual(['ykk-zipper']);
    expect(ids('3D puff embroidery')).toEqual(['puff-embroidery']);
    expect(ids('含税和不含税')).toEqual(['tax-excluded', 'tax-included']);
  });

  it('orders results longest first', () => {
    expect(ids('MOQ for a side-release buckle and lead time')).toEqual(['side-release-buckle', 'lead-time', 'moq']);
  });

  it('returns each term once', () => {
    expect(ids('MOQ? minimum order quantity? 起订量? moq')).toEqual(['moq']);
  });

  it('matches English on word boundaries, in any case', () => {
    expect(ids('canvassing the zippering overlockers')).toEqual([]);
    expect(ids('LEAD TIME')).toEqual(['lead-time']);
    expect(ids('lead-time')).toEqual(['lead-time']);
    expect(ids('Here is the lead. Time is short.')).toEqual([]);
  });

  it('matches simple plurals', () => {
    expect(ids('zippers')).toEqual(['zipper']);
    expect(ids('hat brims')).toEqual(['brim']);
    expect(ids('skipped stitches')).toEqual(['skipped-stitch']);
    expect(ids('shoe boxes')).toEqual(['shoe-box']);
    expect(ids('bills of lading')).toEqual(['bill-of-lading']);
  });

  it('accepts British spelling, accents, full-width letters and slashes', () => {
    expect(ids('colour difference and mould fee').sort()).toEqual(['color-difference', 'mold-fee']);
    expect(ids('applique')).toEqual(['applique']);
    expect(ids('ＦＯＢ宁波')).toEqual(['fob']);
    expect(ids('pay by T/T')).toEqual(['telegraphic-transfer']);
  });

  it('finds trade codes next to digits and Chinese characters', () => {
    expect(ids('按AQL2.5验货，FOB3.2美元').sort()).toEqual(['aql', 'fob', 'inspection']);
  });

  it('ignores everyday words that look like shoe or payment terms', () => {
    expect(ids('Last week I could not reach you, can you handle the upper left corner? New Balance is a brand. Hi Eva, my zip code is 10001')).toEqual([]);
  });

  it.each([
    '之前帮您做过', '最低帮我们算多少', '用透明线车', '我们收到付款了', '其中一定金额', '坐大货车来', '颜色差不多', '出现货物破损', '找长期货源', '黑色卡其裤', '本月结束前',
  ])('does not find a term by accident in %s', (text) => {
    expect(ids(text)).toEqual([]);
  });

  it('still finds 现货 when a factory says 发现货', () => {
    expect(ids('今天可以发现货')).toEqual(['ready-stock']);
  });

  it('skips links and email addresses', () => {
    expect(ids('see https://example.com/canvas-tote-bag or mail moq@zipper.com')).toEqual([]);
    expect(ids('https://example.com/a打样')).toEqual(['sampling']);
  });

  it('respects the limit and handles empty input', () => {
    const text = GLOSSARY.map((term) => term.zh).join('，');
    expect(findGlossaryTerms(text)).toHaveLength(20);
    expect(findGlossaryTerms(text, 5)).toHaveLength(5);
    expect(findGlossaryTerms(text, 0)).toEqual([]);
    expect(findGlossaryTerms(text, Infinity).length).toBe(GLOSSARY.length);
    expect(findGlossaryTerms('')).toEqual([]);
    expect(findGlossaryTerms('👍 123')).toEqual([]);
  });

  it('stays fast on long text', () => {
    const text = '打样要3天，大货交期25天 What is your lead time for canvas bags? '.repeat(1000);
    findGlossaryTerms('warm up');
    const start = performance.now();
    expect(findGlossaryTerms(text).length).toBeGreaterThan(3);
    expect(performance.now() - start).toBeLessThan(1500);
  });
});
