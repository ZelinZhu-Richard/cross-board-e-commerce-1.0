import { normalize } from './normalize.js';
import type { Figure, Scanned } from './types.js';

/**
 * What a figure belongs to. Two translations can hold the same figures and still disagree:
 * "定金30%，尾款70%" against "70% deposit, 30% balance", "100件45元，500件40元" against
 * "100 pcs ¥40, 500 pcs ¥45", "每天500件" against "500 pcs a month", "100箱" against "100 pcs".
 *
 * A lone difference is never reported, because translators drop and add words. Only a contradiction is.
 */

type Words = [name: string, zh: string, en: string][];

/** Things that figures are listed against. Within a group, a figure must keep its own. */
const LABELS: [group: string, words: Words][] = [
  ['pay', [
    ['deposit', '定金|订金|预付|首付|押金', 'deposit|up-?\\s?front|(?:in\\s)?advance|down\\spayment|prepa(?:y|id|yment)'],
    ['balance', '尾款|余款|剩余|剩下|其余|[发出]货前', 'balance|remaining|remainder|rest|before\\s(?:shipment|shipping|dispatch)'],
  ]],
  ['colour', [
    ['black', '黑', 'black'], ['white', '白', 'white'], ['red', '红', 'red'], ['navy', '藏青|藏蓝', 'navy(?:\\sblue)?'], ['blue', '蓝', 'blue'],
    ['green', '绿', 'green'], ['yellow', '黄', 'yellow'], ['gray', '灰', 'gr[ae]y'], ['pink', '粉', 'pink'], ['brown', '棕|咖啡', 'brown|coffee'],
    ['purple', '紫', 'purple'], ['orange', '橙|橘', 'orange'], ['beige', '米色|米白', 'beige|off-white'], ['khaki', '卡其', 'khaki'],
  ]],
  ['fibre', [
    ['rayon', '人棉|人造棉|粘胶|粘纤', 'rayon|viscose'], ['cotton', '棉', 'cotton'], ['polyester', '涤纶|聚酯|涤', 'polyester'],
    ['spandex', '氨纶', 'spandex|elastane|lycra'], ['wool', '羊毛', 'wool'], ['nylon', '尼龙|锦纶', 'nylon'], ['linen', '亚麻', 'linen'],
    ['acrylic', '腈纶', 'acrylic'],
  ]],
  ['side', [
    ['length', '长', 'long|length'], ['width', '宽', 'wide|width'], ['height', '高', 'high|height|tall'], ['depth', '深', 'deep|depth'],
    ['thickness', '厚', 'thick|thickness'],
  ]],
  ['body', [
    ['chest', '胸围', 'chest|bust'], ['shoulder', '肩宽', 'shoulders?'], ['sleeve', '袖长', 'sleeves?'], ['waist', '腰围', 'waist'], ['hip', '臀围', 'hips?'],
    ['collar', '领围', 'collar|neck'], ['brim', '帽檐|帽沿', 'brim'], ['crown', '帽深|帽高', 'crown'], ['heel', '鞋跟|跟高', 'heels?'],
  ]],
  ['cut', [['long', '长款|长袖', 'long(?:er)?[\\s-](?:sleeved?|version|style|one)'], ['short', '短款|短袖', 'short(?:er)?[\\s-](?:sleeved?|version|style|one)']]],
  ['weight', [['gross', '毛重', 'gross|g\\.?w'], ['net', '净重', 'net|n\\.?w']]],
  ['wearer', [['men', '男', "men(?:'?s)?|male"], ['women', '女', "women(?:'?s)?|female|ladies"], ['kids', '童|小孩|孩子', "kids?(?:'?s)?|child(?:ren)?(?:'?s)?"], ['adult', '大人|成人', 'adults?']]],
  ['fee', [
    ['sample', '样品|样衣费|样鞋费|打样', 'samples?|sampling'], ['mould', '模具|开模', 'mou?lds?|tooling'],
    ['plate', '制版|开版|版费', '(?:printing\\s)?plates?|screens?\\s(?:fee|charge|cost)s?|set-?up'],
    ['print', '印花费|印刷费|印标费', 'print(?:ing)?\\s(?:fee|charge|cost)s?'], ['embroidery', '刺绣费|绣花费', 'embroidery\\s(?:fee|charge|cost)s?'],
    ['packing', '包装费', 'pack(?:ing|aging)\\s(?:fee|charge|cost)s?'], ['test', '检测费|测试费|验货费', '(?:test(?:ing)?|inspection)\\s(?:fee|charge|cost)s?'],
    ['shipping', '运费|邮费|快递费|物流费', 'shipping|freight|postage|(?:courier|delivery)\\s(?:fee|charge|cost)s?'],
    ['unit', '单价|出厂价', 'unit\\s(?:price|cost)|price\\sper\\s(?:unit|piece|pair)'],
  ]],
  ['part', [['brim', '帽檐|帽沿', 'brims?|visors?'], ['girth', '帽围|头围', '(?:head\\s)?circumference|girth'], ['crown', '帽深|帽高', 'crown']]],
  ['layer', [['outer', '面布|面料|外层|外料|表布', 'outer|outside|shell|face\\sfabric'], ['lining', '里布|里料|内衬|衬里|内里', 'lining|inner|inside']]],
  ['term', [['exw', '出厂价|EXW', 'exw|ex[- ]works'], ['fob', '离岸价|FOB', 'fob'], ['cif', '到岸价|CIF', 'cif'], ['dap', 'DAP', 'dap'], ['ddp', 'DDP', 'ddp']]],
  ['list', [['full', '原价|正价|吊牌价', '(?:original|regular|normal|list|full)(?:ly|\\sprice)?'], ['reduced', '活动价|促销价|现价|特价|折后价?', '(?:on\\s)?(?:sale|promotion|offer)|(?:sale|promotional|special)\\sprice|now']]],
  ['postage', [
    ['without', '不含运费|不包邮', '(?:without|excluding|excl\\.?|not\\sincluding|before)\\s(?:shipping|freight)|without(?=[.,;]|$)'],
    ['with', '含运费|包邮', '(?:with|including|incl\\.?)\\s(?:shipping|freight)|(?:shipping|freight)\\sincluded'],
  ]],
  ['stage', [['sample', '样品|样衣|样鞋|打样', 'samples?|sampling'], ['bulk', '大货|批量', 'bulk|mass\\sproduction']]],
  ['tax', [
    ['without', '不含税|未税|不带票', '(?:without|before|excluding|excl\\.?|ex)\\s(?:tax|vat)|(?:tax|vat)[\\s-]excluded'],
    ['with', '含税|带票', '(?:with|including|incl\\.?|after)\\s(?:tax|vat)|(?:tax|vat)[\\s-]included'],
  ]],
  ['scale', [['large', '大号', 'large'], ['medium', '中号', 'medium'], ['small', '小号', 'small']]],
  ['product', [
    ['tee', 'T恤', 't-?shirts?|tees?'], ['shirt', '衬衫|衬衣', 'shirts?'], ['hat', '帽', 'hats?|caps?|beanies?'], ['shoe', '鞋', 'shoes?|sneakers?|boots?'],
    ['bag', '包|袋', 'bags?|totes?|backpacks?'],
  ]],
  ['freight', [
    ['sea', '海运', 'sea|ocean'], ['air', '空运', 'air'], ['courier', '快递', 'courier|express'], ['rail', '铁路|中欧班列', 'rail|train'], ['truck', '陆运|卡车', 'truck|road'],
  ]],
  ['channel', [['retail', '零售', 'retail'], ['wholesale', '批发|拿货', 'wholesale'], ['member', '会员', 'members?']]],
  ['scope', [
    ['minimum', '起订|起批', 'moq|minimum\\sorder(?:\\squantity)?'], ['total', '一共|总共|总计|合计|总数', 'total|altogether'], ['each', '每|各|一个颜色', 'per|each|every'],
  ]],
  ['limit', [
    ['within', '以内|以下|不到|少于', '(?:up\\sto|below|under|(?<!not?\\s)(?:less|fewer)\\sthan|within)'],
    ['beyond', '以上|(?<!不)超过', '(?:above|over|(?<!not?\\s)more\\sthan|and\\s(?:up|above|over)|or\\smore)'],
  ]],
  ['order', [['first', '首单|第一单', '(?:first|initial)\\sorder'], ['repeat', '返单|翻单', 're-?orders?|repeat\\sorders?']]],
  ['ordinal', [['1', '第一|首批', 'first|1st'], ['2', '第二', 'second|2nd'], ['3', '第三', 'third|3rd'], ['4', '第四', 'fourth|4th']]],
  ['moment', [
    ['order', '下单|订购', 'order(?:ed|ing)?|placed?|placing'],
    ['pay', '付款|打款|汇款', 'pay(?:ment|s|ing)?|paid'],
    ['ship', '出货|发货|交货|装船|到货|送达', 'ship(?:s|ped|ping|ment)?|deliver(?:y|ed|s)?|loading'],
    ['arrive', '到港|到岸(?!价)', 'arriv(?:es?|ed|al|ing)'],
  ]],
  ['when', [
    ['then', '上次|原来|原先|以前|之前是', 'last\\stime|originally|previously|used\\sto|was|were'],
    ['now', '这次|现在|目前|如今', 'this\\stime|now|currently'],
  ]],
  ['bound', [
    ['min', '最少|至少|最低|最小|不少于|不低于', 'min(?:imum)?|at\\sleast|no\\s(?:less|fewer)\\sthan|not\\sless\\sthan'],
    ['max', '最多|至多|最高|最大|不超过|不多于|不高于', 'max(?:imum)?|at\\smost|up\\sto|no\\smore\\sthan|not\\smore\\sthan'],
  ]],
];

interface Finder {
  group: string;
  re: RegExp;
  names: string[];
}
const FINDERS: Finder[] = LABELS.map(([group, words]) => ({
  group,
  names: words.map((w) => w[0]),
  // One capture group per label. An earlier label wins, so 不含税 is listed before 含税.
  re: new RegExp(words.map(([, zh, en]) => `(${zh}|(?<![A-Za-z])(?:${en})(?![A-Za-z]))`).join('|'), 'gi'),
}));
const SIZE = /(?<![A-Za-z0-9'.-])(XS|S|M|L|XL|X{2,5}L|\d{1,2}XL)(?![A-Za-z0-9'])/g;

/** A款, B型号, "style A". A bare "B" counts once another style is named with its word; a bare "A" may be the article. */
const STYLE_ZH = /(?<![A-Za-z0-9])([A-HJKN-Z])\s?(?:款|型|号)|(?:款式?|型号?)\s?([A-HJKN-Z])(?![A-Za-z0-9])/g;
const STYLE_EN = /(?<![A-Za-z])(?:styles?|models?|designs?|options?|versions?|types?|items?)\s([A-HJKN-Z])(?![A-Za-z0-9'])/gi;
const STYLE_BARE = /(?<![A-Za-z0-9'.-])([B-HJKN-Z])(?![A-Za-z0-9'.])|(?<=\b(?:of|for|and)\s)(A)(?=\s?(?:$|[,.;:]|and\s))/g;

function styles(s: string): { at: number; name: string }[] {
  const named = [...s.matchAll(STYLE_ZH), ...s.matchAll(STYLE_EN)].filter((m) => /[A-Z]/.test(m[1] ?? m[2] ?? ''));
  const bare = [...s.matchAll(STYLE_BARE)];
  if (named.length === 0 && bare.length < 2) return [];
  const hits = new Map<number, string>();
  for (const m of [...named, ...bare]) {
    const name = m[1] ?? m[2] ?? '';
    hits.set(m.index + m[0].indexOf(name), name);
  }
  return [...hits].map(([at, name]) => ({ at, name })).sort((a, b) => a.at - b.at);
}

const BREAK = /[,，、;。!?\n]|(?<!(?<![A-Za-z])[A-Za-z])\.(?=\s|$)|\s(?:and|while|whereas)\s|和|而|(?<=\S)另外/gi;
const STOP = /[;。!?\n.]/;

const FROM_BEFORE = /(?:从|由|\bfrom\s(?:size\s)?|\bbetween\s(?:size\s)?)$/i;
const TO_BEFORE = /(?:(?<![做达拿得收看])(?:到|至)|改成|改为|变成|(?<!\bup\s)\bto\s(?:size\s)?)$/i;
/** Says outright that a value moved, so the other figure is where it came from. */
const CHANGED_BEFORE = /(?:[降升涨减加改调延](?:到|至)|改成|改为|变成)$/;
/** 满1000减100, "¥100 off orders over ¥1,000". */
const SPEND_BEFORE = /(?:满|\b(?:spend|over|above))\s?$/i;
const OFF_BEFORE = /(?:立?减|优惠|便宜)\s?$/;
const OFF_AFTER = /^\s?off(?![A-Za-z])/i;
/** 5000元以上, "over ¥5,000", "500 or more". */
const UNDER_BEFORE = /(?:不到|少于|低于|\b(?:under|below|up\sto|(?:less|fewer)\sthan))\s?$/i;
const OVER_BEFORE = /(?:(?<!不)(?:超过|高于)|\b(?:over|above|(?<!no\s)more\sthan))\s?$/i;
const UNDER_AFTER = /^\s?(?:[^\s\d,，]{1,6}\s)?[件个双只顶条套箱]?(?:以下|以内|or\s(?:less|fewer))/i;
const OVER_AFTER = /^\s?(?:[^\s\d,，]{1,6}\s)?[件个双只顶条套箱]?(?:以上|or\smore|and\s(?:up|over|above))/i;
const NOT_BEFORE = /(?:不是|并非|不要[放发做用]?|\b(?:not|instead\sof|rather\sthan)\s(?:size\s|for\s|the\s)?)$/i;
/** The words between the two ends of a range, with at most one counting word: "500 pcs to 800 pcs". */
const RANGE_LINK = /^\s?[^\s\d,，、;。.!?]{0,7}\s?(?:-{1,2}|~{1,2}|to|through|till|到|至|改成|改为|变成)\s?$/i;
const RANGE_AND = /^\s?[^\s\d,，、;。.!?]{0,7}\s?(?:and|和|与|跟)\s?$/i;

type Tags = Map<string, Set<string>>;

/** Everything each figure is tied to: labels in its clause, its end of a range, the figures beside it. */
function tagsOf(s: string, figures: Scanned[], tokenOf: Map<Scanned, string>): Map<Scanned, Tags> {
  const out = new Map<Scanned, Tags>();
  const tag = (f: Scanned, group: string, value: string): void => {
    let tags = out.get(f);
    if (!tags) out.set(f, (tags = new Map()));
    const set = tags.get(group);
    if (set) set.add(value);
    else tags.set(group, new Set([value]));
  };

  // Which clause and which sentence each position is in. A separator inside a figure (1,000) is not one.
  const inside = new Uint8Array(s.length);
  for (const f of figures) inside.fill(1, f.figure.start, f.figure.end);
  const clause = new Int32Array(s.length + 1);
  const sentence = new Int32Array(s.length + 1);
  let from = 0;
  let c = 0;
  let t = 0;
  for (const m of s.matchAll(BREAK)) {
    if (inside[m.index]) continue;
    clause.fill(c, from, m.index);
    sentence.fill(t, from, m.index);
    from = m.index;
    c++;
    if (STOP.test(m[0])) t++;
  }
  clause.fill(c, from);
  sentence.fill(t, from);

  const groupBy = (key: Int32Array): Map<number, Scanned[]> => {
    const map = new Map<number, Scanned[]>();
    for (const f of figures) {
      const k = key[f.figure.start] ?? 0;
      const list = map.get(k);
      if (list) list.push(f);
      else map.set(k, [f]);
    }
    return map;
  };
  const byClause = groupBy(clause);
  const bySentence = groupBy(sentence);

  const labels = (group: string, hits: { at: number; name: string }[]): void => {
    const perClause = new Map<number, { at: number; name: string }[]>();
    for (const h of hits) {
      const k = clause[h.at] ?? 0;
      const list = perClause.get(k);
      if (list) list.push(h);
      else perClause.set(k, [h]);
    }
    for (const [k, here] of perClause) {
      const figs = byClause.get(k);
      if (!figs) continue;
      const names = new Set(here.map((h) => h.name));
      for (const kind of new Set(figs.map((f) => f.figure.kind))) {
        const same = figs.filter((f) => f.figure.kind === kind);
        // 65%涤纶35%棉: they take turns, so each figure has the label next to it.
        const turns = names.size > 1 && here.length === same.length ? here.map((h, n) => [h, same[n] as Scanned] as const) : [];
        const labelFirst = (turns[0]?.[0].at ?? 0) < (turns[0]?.[1].figure.start ?? 0);
        const regular = turns.every(([h, f], n) => {
          const next = turns[n + 1];
          return labelFirst
            ? h.at < f.figure.start && (!next || next[0].at > f.figure.start)
            : h.at > f.figure.start && (!next || next[1].figure.start > h.at);
        });
        if (turns.length > 0 && regular) for (const [h, f] of turns) tag(f, group, h.name);
        else if (names.size <= 8) for (const f of same) for (const name of names) tag(f, group, name);
      }
    }
  };
  for (const { group, re, names } of FINDERS) {
    const hits: { at: number; name: string }[] = [];
    for (const m of s.matchAll(re)) hits.push({ at: m.index, name: names[m.slice(1).findIndex((x) => x !== undefined)] ?? '' });
    if (hits.length > 0) labels(group, hits);
  }
  const sizes = [...s.matchAll(SIZE)].map((m) => {
    const name = m[1] ?? '';
    return { at: m.index, name: /^X{2,}L$/.test(name) ? `${name.length - 1}XL` : name };
  });
  if (sizes.length > 0) labels('size', sizes);
  const named = styles(s);
  if (named.length > 0) labels('style', named);

  let closing: Scanned | undefined;
  const changed = new Set<Scanned>();
  figures.forEach((f, n) => {
    const { start, end, kind } = f.figure;
    const previous = figures[n - 1];
    const before = s.slice(Math.max(previous?.figure.end ?? 0, start - 16), start);
    const next = figures[n + 1];
    if (next && next.figure.kind === kind && next.figure.start - end <= 14) {
      const link = s.slice(end, next.figure.start);
      if (RANGE_LINK.test(link) || (/(?:\bbetween\s|在)$/i.test(before) && RANGE_AND.test(link))) {
        // 7-8折 is 20-30% off: the discount runs the other way, so either order is right.
        if (![f, next].some((x) => x.alts.some((k) => k.startsWith('zhe:')))) {
          tag(f, 'end', 'from');
          tag(next, 'end', 'to');
        }
        closing = next;
      }
    }
    if (NOT_BEFORE.test(before)) {
      tag(f, 'said', 'no');
    } else if (FROM_BEFORE.test(before)) tag(f, 'end', 'from');
    else if (f !== closing && TO_BEFORE.test(before)) {
      tag(f, 'end', 'to');
      if (CHANGED_BEFORE.test(before)) changed.add(f);
    }
    const after = s.slice(end, end + 18);
    if (UNDER_BEFORE.test(before) || UNDER_AFTER.test(after)) tag(f, 'edge', 'under');
    else if (OVER_BEFORE.test(before) || OVER_AFTER.test(after)) tag(f, 'edge', 'over');
    if (OFF_BEFORE.test(before) || OFF_AFTER.test(s.slice(end, end + 5))) tag(f, 'deal', 'off');
    else if (SPEND_BEFORE.test(before)) tag(f, 'deal', 'spend');
  });
  // The figures in the same clause, or failing that in the same sentence: 100件45元 ties 45元 to 100.
  // Two of a kind say nothing, because a table can be read by row or by column. 满300减30 does.
  const deal = (f: Scanned): string => [...(out.get(f)?.get('deal') ?? [])].join();
  for (const f of figures) {
    const near = byClause.get(clause[f.figure.start] ?? 0) ?? [];
    const around = near.length > 1 ? near : (bySentence.get(sentence[f.figure.start] ?? 0) ?? []);
    if (around.length > 12) continue;
    for (const other of around) {
      const token = tokenOf.get(other);
      if (token === undefined || (other.figure.kind === f.figure.kind && deal(other) === deal(f))) continue;
      tag(f, 'beside', token);
    }
  }
  // These sit right beside their figure, so not having one says something too: "300, not 500".
  for (const group of ['said', 'end', 'deal', 'edge']) {
    // "We can do 2.95" and "get down to 2.80" are no change: a loose "to" needs its "from" before it says anything.
    const kinds = new Set(figures.filter((f) => (group === 'end' ? changed.has(f) || out.get(f)?.get(group)?.has('from') : out.get(f)?.has(group))).map((f) => f.figure.kind));
    for (const f of figures) if (kinds.has(f.figure.kind) && !out.get(f)?.has(group)) tag(f, group, 'none');
  }
  return out;
}

const meet = (a: Set<string>, b: Set<string>): boolean => {
  for (const x of a) if (b.has(x)) return true;
  return false;
};

/**
 * Matched figures that traded places. A figure counts when it lost what it was tied to, took what
 * another figure of its kind was tied to, and that other figure lost its own as well.
 */
export function swapped(source: string, target: string, all: [Scanned, Scanned][]): [Scanned, Scanned][] {
  const links = all.filter(([a, b]) => a.tier !== 'hidden' && b.tier !== 'hidden');
  if (links.length < 2) return [];
  const key = new Map<Scanned, string>();
  for (const [a, b] of links) {
    key.set(a, a.figure.key);
    key.set(b, a.figure.key);
  }
  const ordered = (side: 0 | 1): Scanned[] => links.map((l) => l[side]).sort((x, y) => x.figure.start - y.figure.start);
  const tagsA = tagsOf(source, ordered(0), key);
  const tagsB = tagsOf(target, ordered(1), key);

  const moved = new Map<string, { link: [Scanned, Scanned]; had: Set<string>; has: Set<string> }[]>();
  for (const link of links) {
    const has = tagsB.get(link[1]);
    for (const [group, had] of tagsA.get(link[0]) ?? []) {
      const now = has?.get(group);
      if (!now || meet(had, now)) continue;
      const id = `${link[0].figure.kind} ${group}`;
      const list = moved.get(id);
      if (list) list.push({ link, had, has: now });
      else moved.set(id, [{ link, had, has: now }]);
    }
  }
  const bad = new Set<[Scanned, Scanned]>();
  for (const list of moved.values()) {
    for (const a of list) {
      // Two equal figures (100 black, 100 white) cannot trade places.
      if (list.some((b) => b !== a && b.link[0].figure.key !== a.link[0].figure.key && meet(a.has, b.had))) bad.add(a.link);
    }
  }
  return links.filter((l) => bad.has(l));
}

// ---------------------------------------------------------------- what is being counted

/** Units that hold different amounts. "件" and "pcs" are vague enough to be one unit; "个箱子" is a carton. */
const UNIT_ZH = /\s?[多来余+]?\s?(?:([双对](?![我你他她它于方比应外])|副)|(箱)|(盒)|(托盘|托(?!特))|((?:整|高|平)?柜(?!台|子))|(卷)|(套(?!头|装价))|((?:[件只顶]|个(?=\s?(?:$|[,，、;。!?)]|一[箱盒袋包卷托]|共|以上|以下|以内|起)))(?!\s?(?:大|小|纸|外)?(?:箱|盒|柜|托|套)))|个?(?:大|小|纸|外)?(?:(箱)|(托盘)|(柜)))/y;
const UNIT_EN = /\+?[\s-]{0,2}(?:(pairs?(?!\sof\s(?:pants|jeans|trousers|shorts|leggings|tights|glasses|sunglasses|scissors))|prs?)|(cartons?|ctns?|cases?)|(box(?:es)?)|(pallets?)|(containers?)|(rolls?)|(sets?)|(pcs|pc|pieces?|pces?))(?![A-Za-z])/iy;
const HOLDS_ZH = ['pair', 'carton', 'box', 'pallet', 'container', 'roll', 'set', 'piece', 'carton', 'pallet', 'container'];
const HOLDS_EN = ['pair', 'carton', 'box', 'pallet', 'container', 'roll', 'set', 'piece'];
/** 箱 is a carton or a box; 副 is a pair or a set. */
const LOOSE: Record<string, string> = { 'carton box': '', 'box carton': '', 'pair set': '', 'set pair': '' };

function unitAfter(s: string, end: number): string | undefined {
  for (const [re, names] of [[UNIT_ZH, HOLDS_ZH], [UNIT_EN, HOLDS_EN]] as const) {
    re.lastIndex = end;
    const m = re.exec(s);
    if (m) return names[m.slice(1).findIndex((x) => x !== undefined)];
  }
  return undefined;
}

/** Notes what each count counts, so that 100箱 does not pair with "100 pcs". */
export function noteUnits(s: string, found: Scanned[]): void {
  for (const f of found) {
    if (f.figure.kind !== 'number') continue;
    const { start } = f.figure;
    // 三箱半, "3 cartons and a half": the unit is inside the figure.
    const inner = /[\u4e00-\u9fff]半$|\s[A-Za-z]+\sand\sa\shalf$/.exec(s.slice(start, f.figure.end));
    const end = inner && !/^[万亿千打]/.test(inner[0]) ? start + inner.index : f.figure.end;
    const unit = unitAfter(s, end) ?? (/^\s?码(?![布头])/.test(s.slice(end, end + 3)) || /\bsizes?\s$/i.test(s.slice(Math.max(0, start - 7), start)) ? 'size' : undefined);
    if (unit) f.counts = unit;
  }
}

export const sameUnit = (a: Scanned, b: Scanned): boolean =>
  a.counts === undefined || b.counts === undefined || a.counts === b.counts || `${a.counts} ${b.counts}` in LOOSE;

const PLURAL: Record<string, string> = { box: 'boxes', piece: 'pcs' };
/** "500 pairs" against "500 pcs": without the unit the two would look the same. */
export const withUnit = (f: Scanned): Figure =>
  f.counts ? { ...f.figure, display: `${f.figure.display} ${PLURAL[f.counts] ?? `${f.counts}s`}` } : f.figure;

// ---------------------------------------------------------------- per day, per carton, early March, tax included

interface Terms {
  re: RegExp;
  names: string[];
  /** Different names that can stand for the same thing: 箱 is "carton" or "box". */
  same?: [string, string][];
  /** Shown as "per day". The others are shown in the words of the text. */
  per?: boolean;
}

const MONTH_EN = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|(?:the|this|next|last|each|every)\\smonth';
const YEAR_EN = '(?:the|this|next|last|each|every)\\syear|(?:19|20)\\d\\d';
const early = (when: string): string => `early[\\s-](?:in\\s)?(?:${when})|(?:beginning|start)\\sof\\s(?:${when})`;
const mid = (when: string): string => `mid(?:dle\\sof)?[\\s-](?:${when})`;
const late = (when: string): string => `late[\\s-](?:in\\s)?(?:${when})|end[\\s-](?:of\\s)?(?:${when})`;

/**
 * Words that say what a figure means without being figures. Only a contradiction counts: each side
 * names one, and not the same one. A lone word is a matter of style, and translators drop those.
 */
const TERMS: Terms[] = [
  {
    per: true,
    re: /(每\s?(?:个)?小时|时产|\b(?:per|an|each|every)\shour\b|\bhourly\b)|(每[天日]|日产|\/\s?[天日]|[件双个只顶套条箱]一天|一天(?=\s?(?:能|可|最多|产|做|出|生产|\d))|\b(?:per|a|each|every)\sday\b|\/day\b|\bdaily\b)|(每个?(?:周|星期|礼拜)|周产|\/\s?周|一周(?=\s?(?:能|可|最多|产|做|出|生产|\d))|\b(?:per|a|each|every)\sweek\b|\/week\b|\bweekly\b)|(每个?月|月产|月销|\/\s?月|一个月(?=\s?(?:能|可|最多|产|做|出|生产|\d))|\b(?:per|a|each|every)\smonth\b|\/month\b|\bmonthly\b)|(每个?季度|\b(?:per|a|each|every)\squarter\b|\bquarterly\b)|(每年|年产|年销|\/\s?年|一年(?=\s?(?:能|可|最多|产|做|出|生产|\d))|\b(?:per|a|each|every)\syear\b|\/year\b|\b(?:yearly|annual|annually)\b)/gi,
    names: ['hour', 'day', 'week', 'month', 'quarter', 'year'],
  },
  {
    per: true,
    // "each bag" is often the product itself, so a bag goes with a piece as well.
    re: /([每/]\s?双|(?:\bper\s|\ba\s|\beach\s|\/\s?)(?:pair|pr)\b)|([每/]\s?箱|(?:\bper\s|\ba\s|\beach\s|\/\s?)(?:carton|ctn|case)\b)|((?:\bper\s|\ba\s|\beach\s|\/\s?)box\b)|([每/]\s?盒)|([每/]\s?打|(?:\bper\s|\ba\s|\beach\s|\/\s?)(?:dozen|doz|dz)\b)|(每个?托盘|每托(?!特)|(?:\bper\s|\ba\s|\beach\s|\/\s?)pallet\b)|([每/]\s?件|(?:\bper\s|\ba\s|\beach\s|\/\s?)(?:piece|pc)\b)|([每/]\s?个?(?:胶|塑料|自封|防尘)?袋|[每/]\s?包|(?:\bper\s|\beach\s|\/\s?)(?:poly|plastic\s|zip\s)?(?:bag|pack|packet)\b)/gi,
    names: ['pair', 'carton', 'box', 'small box', 'dozen', 'pallet', 'piece', 'bag'],
    same: [['carton', 'box'], ['small box', 'box'], ['bag', 'piece'], ['bag', 'pair']],
  },
  {
    re: new RegExp(`(月份?(?:初|上中?旬)|early[\\s-]to[\\s-]mid|${early(MONTH_EN)})|(月份?(?:中下?旬|中(?![国间外高低档])|中间)|mid(?:dle)?[\\s-]to[\\s-]late|${mid(MONTH_EN)})|(月份?(?:底|末|下旬)|${late(MONTH_EN)}|\\bmonth[\\s-]end\\b)`, 'gi'),
    names: ['early', 'mid', 'late'],
  },
  {
    re: new RegExp(`(年初|${early(YEAR_EN)})|(年[底末]|${late(YEAR_EN)}|\\byear[\\s-]end\\b)`, 'gi'),
    names: ['early', 'late'],
  },
  {
    re: /(大后天)|(后天|\bday\safter\stomorrow\b)|(明[天日早晚]|\btomorrow\b)|(今[天日早晚]|\b(?:today|tonight)\b)|(前天|\bday\sbefore\syesterday\b)|(昨[天日晚]|\byesterday\b)|(下下周|\bweek\safter\snext\b)|(下(?:个?星期|个?礼拜|周)|\bnext\sweek\b)|((?:[本这]|这个)(?:星期|礼拜|周)|\bthis\sweek\b)|(上(?:个?星期|个?礼拜|周)|\blast\sweek\b)|(下下个?月|\bmonth\safter\snext\b)|(下个?月|\bnext\smonth\b)|((?:本|这个?)月|\bthis\smonth\b)|(上个?月(?!份?[初中底末])|\blast\smonth\b)|(明年|\bnext\syear\b)|(今年|\bthis\syear\b)|(去年|\blast\syear\b)/gi,
    names: ['in 3 days', 'in 2 days', 'tomorrow', 'today', '2 days ago', 'yesterday', 'week+2', 'week+1', 'week', 'week-1', 'month+2', 'month+1', 'month', 'month-1', 'year+1', 'year', 'year-1'],
  },
  {
    re: /(不含税|未税|不带票|税前|(?:without|before|excluding|excl\.?|ex|exclusive\sof|plus)\s(?:tax|vat)\b|\b(?:tax|vat)(?:es)?[\s-](?:is\s|are\s)?(?:not\sincluded|excluded|extra)\b|\bnot\s(?:including|include)\s(?:the\s)?(?:tax|vat)\b|n't\sinclude\s(?:the\s)?(?:tax|vat)\b)|((?<!不)含税|(?<!不)带票|税后|\b(?:with|including|includes?|incl\.?|inclusive\sof|after)\s(?:the\s)?(?:tax|vat)\b|\b(?:tax|vat)(?:es)?[\s-](?:is\s|are\s)?included\b)/gi,
    names: ['without tax', 'with tax'],
  },
  {
    re: /(不含运费|不包邮|运费(?:另[算计付]|自理|到付)|\b(?:shipping|freight)\s(?:is\s)?collect\b|(?:without|excluding|excl\.?|not\sincluding|not\sinclude|n't\sinclude)\s(?:the\s)?(?:shipping|freight|delivery|postage)\b|\b(?:shipping|freight|delivery|postage)\s(?:is\s|costs?\s)?(?:(?:are\s)?not\sincluded|excluded|extra)\b)|((?<!不)含运费|(?<!不)包邮|免运费|运费(?:已|预)付|\b(?:shipping|freight)\s(?:is\s)?pre-?paid\b|\b(?:including|includes?|incl\.?)\s(?:the\s)?(?:shipping|freight|delivery|postage)\b|\bfree\s(?:shipping|delivery)\b|\b(?:shipping|freight|delivery|postage)\s(?:is\s)?(?:included|free)\b)/gi,
    names: ['without shipping', 'with shipping'],
  },
  {
    // The minimum for each colour is not the minimum for the order.
    re: /(每[个款种]?(?:颜色|色|款式?|尺码|码)|单色|(?:\bper|\beach|\bevery)\s(?:colou?r|style|size|design)\b)|(一共|总共|总计|合计|加起来|\b(?:in\stotal|altogether|overall|all\stogether)\b)/gi,
    names: ['of each', 'in total'],
  },
  {
    re: /(定金|订金|首付款?|\bdeposits?\b|\bdown\spayments?\b)|(尾款|余款|\bbalance\b(?!\s(?:bike|the))|\b(?:remaining|final)\s(?:payment|amount)\b)/gi,
    names: ['deposit', 'balance'],
  },
  {
    re: /(折前|优惠前|\bbefore\s(?:the\s|any\s)?discounts?\b)|(折后|优惠后|\bafter\s(?:the\s|a\s|any\s)?discounts?\b)/gi,
    names: ['before discount', 'after discount'],
  },
];

/** "within a week" is a deadline, not a rate. */
const DEADLINE = /\b(?:in|within|about|around|after|for|takes?|need|than|least|wait|another|only|be|is)\s$/i;

function named(text: string, { re, names, per }: Terms): Map<string, Figure> {
  const s = normalize(text);
  const out = new Map<string, Figure>();
  for (const m of s.matchAll(re)) {
    if (/^an?\s/i.test(m[0]) && DEADLINE.test(s.slice(Math.max(0, m.index - 9), m.index))) continue;
    const name = names[m.slice(1).findIndex((x) => x !== undefined)] ?? '';
    if (out.has(name)) continue;
    // 3月底 says more than 月底.
    const start = per ? m.index : m.index - (/(?:\d{1,2}|[一二三四五六七八九十]{1,2}|[本下上这]个?)$/.exec(m[0].startsWith('月') ? s.slice(Math.max(0, m.index - 3), m.index) : '')?.[0].length ?? 0);
    const end = m.index + m[0].length;
    const raw = text.slice(start, end);
    out.set(name, { kind: 'measure', raw, start, end, key: `measure:${per ? 'per' : 'term'}:${name}`, display: per ? `per ${name}` : raw });
  }
  return out;
}

/** "每天500件" against "500 pcs a month": both sides name a period, and not the same one. */
export function changedTerms(source: string, target: string): { missing: Figure[]; unexpected: Figure[] } {
  const missing: Figure[] = [];
  const unexpected: Figure[] = [];
  for (const terms of TERMS) {
    const a = named(source, terms);
    const b = named(target, terms);
    const alike = (x: string, y: string): boolean => x === y || (terms.same?.some(([p, q]) => (p === x && q === y) || (p === y && q === x)) ?? false);
    const lost = [...a].filter(([x]) => ![...b.keys()].some((y) => alike(x, y))).map(([, f]) => f);
    const gained = [...b].filter(([y]) => ![...a.keys()].some((x) => alike(x, y))).map(([, f]) => f);
    if (lost.length === 0 || gained.length === 0) continue;
    missing.push(...lost);
    unexpected.push(...gained);
  }
  return { missing, unexpected };
}

// ---------------------------------------------------------------- at least 500, at most 500

type Side = 'under' | 'over' | 'before' | 'after' | 'until' | 'since' | 'up' | 'down';
const AGAINST: [Side, Side][] = [['under', 'over'], ['under', 'after'], ['before', 'after'], ['before', 'since'], ['until', 'after'], ['up', 'down']];

const ABOUT_ZH = '(?:了|约|大约|大概|差不多)?\\s?$';
const ABOUT_EN = '\\s(?:(?:by|of|about|around|another|the\\sprice)\\s){0,2}$';
/** Right before and right after a figure. */
const SIDES: [side: Side, before: RegExp | null, after: RegExp | null][] = [
  [
    'under',
    /(?:不到|(?<!不)(?:少于|低于)|不多于|不高于|最多|至多|顶多|(?:不|别|没|未)(?:能|会|得|要|可|可以|有)?超过)[^\d,，、。;!?]{0,6}$|\b(?:under|below|up\sto|within|at\smost|a\smaximum\sof|(?<!(?:no|not)\s)(?:less|fewer)\sthan|(?:no|not|n't)\s(?:be\s|go\s)?(?:more\sthan|over|above|exceed(?:ing)?))\s(?:[a-z]+\s)?$/i,
    /^\s?[件个双只顶条套箱]?(?:以内|之内|以下)|^内(?![部衬里袋胆存销容径长盒包])|^\s(?:[a-z]+\s){0,2}(?:or\s(?:less|fewer|under)|at\smost|max(?:imum)?)(?![a-z])/i,
  ],
  [
    'over',
    /(?:(?<!(?:不|别|没|未)(?:能|会|得|要|可|可以|有)?)超过|(?<!不)(?:多于|高于)|至少|最少|不少于|不低于)[^\d,，、。;!?]{0,6}$|\b(?:(?<!(?:no|not|n't|be|go)\s)(?:over|above|more\sthan)|at\sleast|a\sminimum\sof|(?:no|not)\s(?:less|fewer)\sthan|(?<!(?:not|n't)\s)exceed(?:s|ing)?)\s(?:[a-z]+\s)?$/i,
    /^\s?[件个双只顶条套箱]?(?:以上|起(?!来))|^\s(?:[a-z]+\s){0,2}(?:or\smore|and\s(?:up|over|above)|at\sleast|min(?:imum)?)(?![a-z])/i,
  ],
  [
    'before',
    /提前\s?$|\b(?:by|before|no\slater\sthan|prior\sto|ahead\sof)\s(?:the\s|about\s)?$/i,
    /^\s?(?:之前|以前|前(?![后面台片幅身往襟掌]))|^\s(?:before|earlier|ago|ahead|in\sadvance|prior)(?![a-z])/i,
  ],
  [
    'after',
    /\b(?:after|from|since)\s(?:the\s|about\s)?$/i,
    /^\s?(?:之后|以后|后(?![面续片幅身台跟期道]))|^\s(?:later|after|from\s(?:now|today))(?![a-z])/i,
  ],
  // 收到定金后35天, 发货前7天. Apart from the two above: 付款后7天发货 may well become "within 7 days of payment".
  ['until', /[货运船样单款港产]之?前(?:的|约|大约|大概|至少)?\s?$/, null],
  ['since', /(?<![最今然])之?后(?:的|约|大约|大概)?\s?$/, null],
  [
    'up',
    new RegExp(`(?:涨价?|上涨|上调|提价|提高|增加|加[价收]?|贵|多收|(?:加急|附加)费)${ABOUT_ZH}|\\b(?:up|rises?|rose|rising|rais(?:e[sd]?|ing)|increas(?:e[sd]?|ing)|add(?:s|ed)?|extra|higher)${ABOUT_EN}`, 'i'),
    /^的?(?:涨幅|附加费)|^\s(?:(?:price\s)?increase|rise|more(?!\sthan)|higher|extra|surcharge)(?![a-z])/i,
  ],
  [
    'down',
    new RegExp(`(?:降价?|下降|下调|降低|减少|便宜|优惠|让利|立?减免?|少收)${ABOUT_ZH}|\\b(?:down|cut(?:s|ting)?|drop(?:s|ped)?|falls?|fell|lower(?:s|ed|ing)?|reduc(?:e[sd]?|ing|tion)|decreas(?:e[sd]?|ing)|discount|save)${ABOUT_EN}`, 'i'),
    /^的?(?:优惠|折扣|降幅)|^\s(?:(?:price\s)?(?:reduction|decrease|drop|cut)|off|less(?!\sthan)|lower|cheaper|discount)(?![a-z])/i,
  ],
];
const DATED = /^(?:date:(?!W)|measure:(?:day|workday|week|month|year|hour|minute):)/;
/** "We cannot do under 500" is "at least 500" in other words, so nothing in a sentence that denies something is compared. */
const DENIED = /[不没别未无勿非]|除非|否则|只有|\b(?:no|not|never|without|unless|only|cannot|otherwise|none|nor)\b|n't\b/i;
/** These hold a "not" and deny nothing. */
const FIXED =
  /不到|不少于|不低于|不多于|不高于|(?:不|别|没|未)(?:能|会|得|要|可|可以|有)?超过|不含|不包|不带|不过|不错|不好意思|不同|对不起|差不多|没问题|没事|未税|不良率?|不锈钢|不织布|不[褪掉退]色|不起球|不变形|不缩水|无[纺缝线框胶]|非织造|个别|分别|特别|级别|区别|别针|\b(?:no|not)\s(?:more|less|fewer|over|later)\sthan\b|\bnot\s(?:over|above|include[ds]?|including)\b|(?:\bnot|n't)\s(?:be\s|go\s)?(?:over|above|more\sthan|exceed)\b|\bnot\sexceed(?:ing)?\b|\bno\sproblem\b/gi;

function sidesOf(s: string, { figure: f }: Scanned): Map<Side, string> {
  const out = new Map<Side, string>();
  // The scan reads 天内 and 日以内 as units, so the end of the figure can hold the word.
  const inner = /(?:以|之)?内$/.exec(s.slice(f.start, f.end))?.[0].length ?? 0;
  const before = s.slice(Math.max(0, f.start - 24), f.start);
  const after = s.slice(f.end - inner, f.end + 28);
  for (const [side, first, last] of SIDES) {
    if ((side === 'up' || side === 'down') && f.kind !== 'money' && f.kind !== 'percent') continue;
    if (['before', 'after', 'until', 'since'].includes(side) && !DATED.test(f.key)) continue;
    const m = first?.exec(before) ?? last?.exec(after);
    // "delayed by 3 weeks" is not a deadline.
    if (m && !(side === 'before' && f.kind !== 'date' && /^by\s/i.test(m[0]))) out.set(side, m[0].trim());
  }
  return out;
}

/** 至少500件 against "at most 500": the figure is right and the meaning is the opposite. */
export function flipped(source: string, target: string, links: [Scanned, Scanned][]): { missing: Figure[]; unexpected: Figure[] } {
  const missing: Figure[] = [];
  const unexpected: Figure[] = [];
  const same = new Map<string, [Scanned, Scanned][]>();
  for (const l of links) {
    if (l[0].tier === 'hidden' || l[1].tier === 'hidden') continue;
    same.set(l[0].figure.key, [...(same.get(l[0].figure.key) ?? []), l]);
  }
  for (const [[a, b], ...more] of [...same.values()] as [[Scanned, Scanned], ...[Scanned, Scanned][]][]) {
    // The same figure twice: which one is which is a guess.
    if (more.length > 0) continue;
    const had = sidesOf(source, a);
    const has = had.size > 0 ? sidesOf(target, b) : had;
    if (has.size === 0 || [...had.keys()].some((x) => has.has(x))) continue;
    const clash = AGAINST.flatMap(([x, y]) => [[x, y], [y, x]] as const).find(([x, y]) => had.has(x) && has.has(y));
    if (!clash || denies(source, a) || denies(target, b)) continue;
    missing.push(told(source, a.figure, had.get(clash[0]) ?? ''));
    unexpected.push(told(target, b.figure, has.get(clash[1]) ?? ''));
  }
  return { missing, unexpected };
}

function denies(s: string, { figure }: Scanned): boolean {
  const from = Math.max(...['。', ';', '!', '?', '\n', '. '].map((stop) => s.lastIndexOf(stop, figure.start - 1))) + 1;
  const rest = s.slice(figure.end).search(/[。;!?\n]|\.\s/);
  return DENIED.test(s.slice(from, rest < 0 ? undefined : figure.end + rest).replace(FIXED, ' '));
}

/** The figure with the word that turned it round, in the order of the text: "at least 500", "500件以上". */
function told(s: string, f: Figure, word: string): Figure {
  const at = s.slice(0, f.start).trimEnd().endsWith(word);
  return { ...f, display: at ? `${word} ${f.display}` : `${f.display} ${word}` };
}
