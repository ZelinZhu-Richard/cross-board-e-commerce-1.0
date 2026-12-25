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
    ['balance', '尾款|余款|剩余|剩下|其余', 'balance|remaining|remainder|rest'],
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
    ['ship', '出货|发货|交货|装船|到货|送达', 'ship(?:s|ped|ping|ment)?|deliver(?:y|ed|s)?|loading'],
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
    const { start, end } = f.figure;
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

// ---------------------------------------------------------------- per day, per carton

const RATES: [group: string, re: RegExp, names: string[]][] = [
  [
    'time',
    /(每\s?(?:个)?小时|时产|\b(?:per|an|each|every)\shour\b|\bhourly\b)|(每[天日]|日产|[件双个只顶套条箱]一天|一天(?=\s?(?:能|可|最多|产|做|出|生产|\d))|\b(?:per|a|each|every)\sday\b|\/day\b|\bdaily\b)|(每个?(?:周|星期|礼拜)|周产|一周(?=\s?(?:能|可|最多|产|做|出|生产|\d))|\b(?:per|a|each|every)\sweek\b|\/week\b|\bweekly\b)|(每个?月|月产|月销|一个月(?=\s?(?:能|可|最多|产|做|出|生产|\d))|\b(?:per|a|each|every)\smonth\b|\/month\b|\bmonthly\b)|(每个?季度|\b(?:per|a|each|every)\squarter\b|\bquarterly\b)|(每年|年产|年销|一年(?=\s?(?:能|可|最多|产|做|出|生产|\d))|\b(?:per|a|each|every)\syear\b|\/year\b|\b(?:yearly|annual|annually)\b)/gi,
    ['hour', 'day', 'week', 'month', 'quarter', 'year'],
  ],
  [
    'pack',
    /([每/]\s?双|(?:\bper\s|\ba\s|\beach\s|\/\s?)(?:pair|pr)\b)|([每/]\s?箱|(?:\bper\s|\ba\s|\beach\s|\/\s?)(?:carton|ctn|case|box)\b)|([每/]\s?打|(?:\bper\s|\ba\s|\beach\s|\/\s?)(?:dozen|doz|dz)\b)|(每个?托盘|每托(?!特)|(?:\bper\s|\ba\s|\beach\s|\/\s?)pallet\b)|([每/]\s?件|(?:\bper\s|\ba\s|\beach\s|\/\s?)(?:piece|pc)\b)/gi,
    ['pair', 'carton', 'dozen', 'pallet', 'piece'],
  ],
];

/** "within a week" is a deadline, not a rate. */
const DEADLINE = /\b(?:in|within|about|around|after|for|takes?|need|than|least|wait|another|only|be|is)\s$/i;

function rates(text: string, re: RegExp, names: string[]): Map<string, Figure> {
  const s = normalize(text);
  const out = new Map<string, Figure>();
  for (const m of s.matchAll(re)) {
    if (/^an?\s/i.test(m[0]) && DEADLINE.test(s.slice(Math.max(0, m.index - 9), m.index))) continue;
    const name = names[m.slice(1).findIndex((x) => x !== undefined)] ?? '';
    if (!out.has(name)) {
      out.set(name, { kind: 'measure', raw: text.slice(m.index, m.index + m[0].length), start: m.index, end: m.index + m[0].length, key: `measure:per:${name}`, display: `per ${name}` });
    }
  }
  return out;
}

/** "每天500件" against "500 pcs a month": both sides name a period, and not the same one. */
export function changedRates(source: string, target: string): { missing: Figure[]; unexpected: Figure[] } {
  const missing: Figure[] = [];
  const unexpected: Figure[] = [];
  for (const [, re, names] of RATES) {
    const a = rates(source, re, names);
    const b = rates(target, re, names);
    const lost = [...a].filter(([name]) => !b.has(name)).map(([, f]) => f);
    const gained = [...b].filter(([name]) => !a.has(name)).map(([, f]) => f);
    if (lost.length === 0 || gained.length === 0) continue;
    missing.push(...lost);
    unexpected.push(...gained);
  }
  return { missing, unexpected };
}
