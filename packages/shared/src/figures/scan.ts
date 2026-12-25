import type { Locale } from '../locale.js';
import {
  alternation, COUNT, EN_COUNTERS, EN_MEASURE, EN_MONEY, FABRIC, MONEY_PREFIX, MONTHS, ONE_IDIOM, SYMBOL, UNIT_LABEL, ZH_COUNTERS,
  ZH_IDIOMS, ZH_MEASURE, ZH_MONEY, ZH_UNIT_GUARD, type Unit,
} from './lexicon.js';
import { counterAt, HAN_DIGIT, isHan, readArabic, readChinese, readEnglish, type Num } from './numerals.js';
import { normalize } from './normalize.js';
import { add, eq, HALF, isInt, lt, mul, ONE, parseRat, pretty, rat, str, sub, type Rat } from './rational.js';
import type { Figure, FigureKind, Scanned, Tier } from './types.js';

/** Runs a sticky regex at one position. Every regex here is anchored that way, so scanning stays linear. */
function at(re: RegExp, s: string, i: number): RegExpExecArray | null {
  re.lastIndex = i;
  return re.exec(s);
}

const HN = '(?:\\d{1,2}|[一二三四五六七八九]?十[一二三四五六七八九]?|[一二三四五六七八九])';
const HY = '(?:(?:19|20)\\d{2}|[一二][〇零一二三四五六七八九]{3})';
const MON =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const DAY = '(3[01]|[12]\\d|0?[1-9])(?!\\d)(st|nd|rd|th)?(?![A-Za-z])';

const RE = {
  url: /(?:https?:\/\/|www\.)[A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]{1,2000}/iy,
  email: /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){1,4}/y,
  long: /\d[\d,.]{59,}/y,
  iso: /((?:19|20)\d{2})([-/.])(\d{1,2})\2(\d{1,2})(?![\d])/y,
  zhDate: new RegExp(
    `(?:(${HY}|\\d{2}(?=\\s?年\\s?\\d))\\s?年\\s?)?(${HN})\\s?月(?:份)?(?:\\s?(${HN})(?:\\s?[日号]|(?=\\s?(?:之?前|以前|左右|发|出货|交货|到货|开始|[-~至到]\\s?${HN}\\s?[日号]))))?(?:\\s?[-~至到]\\s?(${HN})\\s?[日号])?`,
    'y',
  ),
  zhMonths: new RegExp(`(${HN})\\s?[-~至到]\\s?(${HN})\\s?月(?!内)`, 'y'),
  zhYear: new RegExp(`(${HY})\\s?年`, 'y'),
  zhWeekday: /(?:周|星期|礼拜)([一二三四五六日天])(?![次个件双款箱批顶条套十百千万点])/y,
  enMonthDay: new RegExp(`(${MON})(?:\\.\\s?|\\s{1,2}|-)?(?:the\\s)?${DAY}`, 'iy'),
  enDayRange: new RegExp(`\\s?(?:-|to|through|till|until)\\s?${DAY}`, 'iy'),
  enDayAnd: new RegExp(`\\s?(?:and|to|-)\\s?${DAY}`, 'iy'),
  enYear: /(?:,\s?|\s|-)((?:19|20)\d{2})(?![\d.,]\d|\d)/y,
  enMonth: new RegExp(`(${MON})\\.?(?![A-Za-z])`, 'iy'),
  enDayMonth: new RegExp(`${DAY.replace('(?![A-Za-z])', '')}(?:\\s?(?:-|to)\\s?${DAY.replace('(?![A-Za-z])', '')})?(?:\\s(?:of\\s)?|-)?(${MON})(?![A-Za-z])`, 'iy'),
  enWeekday: /(?:(mon|tues|wednes|thurs|fri|satur|sun)days?)(?![A-Za-z])/iy,
  enWeekdayAbbr: /(Mon|Tues?|Wed|Thu(?:rs?)?|Fri)(?![A-Za-z])/y,
  /** 10.15号 is October 15. */
  dotDate: /(1[0-2]|0?[1-9])\.(3[01]|[12]\d|0?[1-9])\s?[号日](?![码色线召])/y,
  /** 26年秋冬, 25春夏款, SS26, "FW 2026". */
  zhSeason: /(20\d{2}|2\d|3\d)年?(?=\s?(?:新款)?(?:春|夏|秋|冬)(?:[春夏秋冬]|季|款|装|新|$|[\s,，。]))/y,
  enSeason: /(?:SS|AW|FW|S\/S|A\/W|F\/W)\s?['-]?(20\d{2}|2\d|3\d)(?!\d|[A-Za-z])/y,
  /** 40HQ, 20GP, 40' HQ, 20': container lengths in feet. */
  container: /(20|40|45|53)(?:\s?(?:'(?!')|ft|foot|feet|尺)?\s?-?(?:HQ|HC|GP|DV|OT|RF)(?![A-Za-z0-9])|'(?!['A-Za-z0-9]))/y,
  quarterHour: /([一三])刻钟/y,
  aroundClock: /(?:7\s?[x*]\s?24|24\s?[x*]\s?7)(?!\d)(?:\s?(?:小时|hours?|hrs?))?/iy,
  /** 满1000减100, 满500包邮: a spend threshold. The yuan goes without saying. */
  spend: /满\s?\d[\d,.]*[万千]?\s?(?:立?减|返|送|包邮|免邮|免运费|打)/g,
  slashDate: /(\d{1,2})\/(\d{1,2})(?:\/((?:19|20)\d{2}|2[4-9]|3\d))?(?![\d/])/y,
  ratio: /(\d{1,3})\s?[:比]\s?(\d{1,3})(?![\d:])/y,
  clock: /([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?(?![\d:])\s?(am|pm|a\.m\.|p\.m\.)?/iy,
  enHour: /(1[0-2]|0?[1-9])\s?(am|pm|a\.m\.|p\.m\.|o'?clock)(?![A-Za-z])/iy,
  zhClock: new RegExp(
    `(上午|早上|早晨|凌晨|下午|晚上|傍晚|中午|今晚|明早|明晚|晚|早)?\\s?(${HN}|两)\\s?点(?:钟|整|(半)|([一三])刻|(${HN})分?(?!\\d|个))?`,
    'y',
  ),
  zhSplit: /([一二三四五六七八九])([一二三四五六七八九])(?:开|分成|分账|付款)/y,
  zhHalfSplit: /对半(?:开|分)?/y,
  zhPermille: /千分之([一二三四五六七八九十]{1,3}|\d{1,3}(?:\.\d{1,2})?)/y,
  zhPercent: /百分之(百|[零一二两三四五六七八九十百]{1,6}(?:点[零一二三四五六七八九]{1,3})?|\d{1,4}(?:\.\d{1,3})?)/y,
  zhFraction: /([一二两三四五六七八九十]{1,3}|\d{1,3})分之([一二两三四五六七八九十]{1,3}|\d{1,3})/y,
  zhOrdinal: /第\s?(\d{1,4}|[一二两三四五六七八九十百]{1,6})(季度)?/y,
  zhQuarter: /([一二三四1-4])季度/y,
  vagueZh: /(?:好?几|数)[十百千万亿]+(?!分之|量)[多来余]?/y,
  /** 百来件, 千把双: about a hundred, about a thousand. */
  aboutZh: /[百千万][来把](?=\s?[\u4e00-\u9fff])/y,
  aboveZh: /[上过近超破成](百|千|万|百万|千万)(?!分)/y,
  thisTwo: /(?:[这前那]两(天|周|个月|年)?|过两(天|周|个月|年))/y,
  every: /每\s?(天|日|周|星期|个星期|月|个月|年|小时|个小时)?/y,
  half: /half/iy,
  enOrdinal: /(\d{1,3})(st|nd|rd|th)(?![A-Za-z])/iy,
  enOrdinalWord: /(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth)(?![A-Za-z])/iy,
  quarterName: /Q([1-4])(?![A-Za-z0-9])/y,
  quarterWord: /(first|second|third|fourth|1st|2nd|3rd|4th)\squarter(?![A-Za-z])/iy,
  two: /(?:both|either|twice|double|dual)(?![A-Za-z])/iy,
  single: /(?:once|single)(?![A-Za-z])/iy,
  triple: /triple(?![A-Za-z])/iy,
  vagueEn: /(?:a\sfew|several|many|some)\s(?:hundreds?|thousands?|millions?|dozens?)(?![A-Za-z])/iy,
  dayOrTwo: /(an?\s(day|week|month|year|hour))\sor\s(?:two|2)(?![A-Za-z0-9])/iy,
  gsmPhrase: /每平(?:方米?|米)\s?(?:约|大概|是|为)?\s?(\d{2,4}(?:\.\d)?|[一二两三四五六七八九十百]{2,6})\s?克/y,
  perTime: /(?:per|each|every|all|(?:(?:over|across|during|throughout|within|for|in)\s)?the(?:\s(?:full|whole|entire))?)\s(day|week|month|year|hour)(?![A-Za-z])/iy,
  xl: /(X{2,5}|\d{1,2}X)L(?![A-Za-z0-9])/y,
  size: /(EU|EUR|US|UK|FR|IT|JP|CN|欧码|美码|英码)\s?(?:size\s?|码\s?|[:#]\s?)?(\d{1,2}(?:\.5)?)(?![\dA-Za-z%/]|[.,]\d)(?:\s?(-|~|to|至|到)\s?(\d{1,2}(?:\.5)?)(?![\dA-Za-z%/]|[.,]\d))?\s?码?/iy,
  pantone: /(?:pantone|潘通|PMS)(?:\s?(?:色号|色卡|color|colour|no\.?))?\s{0,2}[#:]?\s{0,2}(\d{2}-\d{4}|\d{3,4}|[A-Za-z]{3,8}(?=\s?(?:TCX|TPX|TPG|C|U)(?![A-Za-z])))(?:\s?(TCX|TPX|TPG|TN|CP|C|U)(?![A-Za-z0-9]))?/iy,
  tcx: /(\d{2}-\d{4})\s?(TCX|TPX|TPG|TN)(?![A-Za-z0-9])/iy,
  oeko: /oeko-?\s?tex(?:®)?(?:\s?(?:standard|标准|std))?\s?(100)?(?!\d)/iy,
  prop65: /(?:prop(?:osition)?\.?\s?65|CA\s?65|加州\s?65)(?!\d)/iy,
  aql: /AQL\s?(?:of\s|为|是|[:=])?\s?(\d(?:\.\d{1,2})?)(?![\d])/iy,
  standard: /(ISO|EN|ASTM|DIN|BS|GB|GB\/T|FZ\/T|QB\/T|AATCC|JIS|SA|UL)(?:\s|-)?([A-Z]?\d{1,6}(?:[-.]\d{1,4}){0,2}(?::\d{4})?)(?![A-Za-z0-9])/y,
  brand: /(YKK|SBS|RIRI|LAMPO|YCC|SAB)(?![A-Za-z])/y,
  multiDot: /\d{1,8}(?:\.\d{1,8}){2,8}/y,
  permille: /(\d{1,3}(?:\.\d{1,3})?)\s?‰/y,
  liang: /([二三四五六七八九])两(?![个件双条只顶套款种箱天周年次色])/y,
  karat: /(9|10|14|18|22|24)\s?k(?=\s?-?(?:gold|rose|white|plated|金|镀|玫瑰))/iy,
  denier: /(\d{2,4})(?:\s?-?(?:denier)(?![A-Za-z])|旦)/iy,
  yuanTail: /([1-9一二两三四五六七八九]|\d{2})(毛钱?|角钱?)?/y,
  /** 一毛五一个 is 0.15 each: the 一 that follows starts "a piece". */
  maoTail: /[1-9一二三四五六七八九](?![\d.,二两三四五六七八九十百千万]|一(?!\s?[个件双只条顶套张米码]))/y,
  metreTail: /[1-9二三四五六七八九](?![\d.,一二两三四五六七八九十百千万])/y,
  fenTail: /([1-9一二两三四五六七八九])分/y,
  range: /\s{0,2}(?:-{1,2}|~{1,2}|至|到|to|through|till|or|或者?|\/)\s{0,2}/iy,
  rangeAnd: /\s?(?:and|和|与|跟|to|-)\s?/iy,
  dim: /\s?(?:[(（]?(?:长|宽|高|厚|深|L|W|H|D)[)）]?)?\s?(?:[x*]|乘以?|by(?=\s))\s?(?:[(（]?(?:长|宽|高|厚|深|L|W|H|D)[)）]?\s?)?/iy,
  dimZh: /[,，、\s]{0,2}(?:宽|高|厚|深|底)度?[:约是为]?\s?/y,
  dimStart: /(?:长|底)度?[:约是为]?\s?$/,
  percent: /\s?-?(?:%|percent(?:age\spoints?)?|per\scent|pct|个?百分点|个点(?!儿))/iy,
  approx: /\s?(?:[多来余几]|\+|plus(?=\s))/iy,
  geHalf: /\s?个半多?(月|星期|礼拜|小时|钟头)/y,
  halfTail: /半(?![价袖身自码成高拉掌天年月])/y,
  /** 三箱半, 两柜半的货. Anything else after 半 is more likely a word of its own: 三件半袖, 两个半透明. */
  countHalf: /半(?=$|[\s,，、。.;!?)）的左多了吧呢就才共或到和]|以[上内下])/y,
  /** "three cartons and a half" */
  enCountHalf: /(?:\s{1,2}|-)[A-Za-z]+\sand\sa\shalf(?=$|\s?[,.;!?)]|\s(?:of|in|for|is|are|and|to)(?![A-Za-z]))/y,
  /** Net 30, net-60: days until payment is due. */
  netDays: /net(?:\s|-)?(\d{1,3})(?:(\s?[-/]\s?|\s(?:to|or)\s)(\d{1,3}))?(?![\dA-Za-z%]|[.,]\d)(?!\s?(?:[-/]?\s?(?:calendar\s|business\s|working\s)?(?:days?|months?|weeks?|kgs?|g|grams?|lbs?|pcs|pieces?|pairs?|cartons?|cm|ml|l|oz|percent|yuan|rmb|usd|dollars?)(?![A-Za-z])|%))/iy,
  /** 月结30, with the 天 left out. */
  zhNetDays: /月结\s?(\d{1,3}|[三四六九]十)(?![\d%.]|\s?[天日个月号元块折件%])/y,
  enHalfTail: /\s(?:and\sa\shalf|and\sone\shalf)(?![A-Za-z])/iy,
  inch: /\s?(?:["″”]|'')/y,
  zhMoney: new RegExp(`\\s?(${alternation(ZH_MONEY.keys())})`, 'y'),
  mao: /\s?(毛|角)(?!巾|衣|呢|球|绒|料|边|度|落|形|型|帽|扣|星|架|铁|裤|包|袋|标|领|眼|钉)/y,
  zhMeasure: new RegExp(`\\s?个?(${alternation(ZH_MEASURE.keys())})`, 'y'),
  enMoney: new RegExp(`(?:\\s{0,2}|-)(${alternation(EN_MONEY.keys())})(?![A-Za-z0-9])`, 'iy'),
  enMeasure: new RegExp(`(?:\\s{0,2}|-)(${alternation(EN_MEASURE.keys())})(?![A-Za-z0-9²³])`, 'iy'),
  /** "two more weeks", "5 full days" */
  moreTime: /\s(?:more|extra|additional|further|full|whole)(?=\s(?:(?:working|business)\s)?(?:minute|hour|day|week|month|year)s?(?![A-Za-z]))/iy,
  prefix: new RegExp(`(${alternation(MONEY_PREFIX.keys())})\\s?[:]?\\s?`, 'iy'),
  per: /\s?(?:\/|(?<![A-Za-z])per\s|每)\s?(公斤|千克|斤|克|吨|磅|米|码|升|平方米|平米|平方|立方米|立方|打|(?:kgs?|kilo|kilogram|jin|catty|g|gram|ton|lb|pound|oz|ounce|meters?|metres?|m|yards?|yds?|sqm|m2|m²|sq\sm|square\smeter|square\smetre|sq\sft|cbm|m3|m³|liter|litre|l|dozen|doz|dz)(?![A-Za-z0-9]))/iy,
};

const WEEKDAY_ZH: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 7, 天: 7 };
const WEEKDAY_EN = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth'];
const TIME_ZH: Record<string, string> = { 天: 'day', 日: 'day', 周: 'week', 月: 'month', 年: 'year' };
const RATE_AFTER = /^\s?(?:能|可|大概|最多|最少|产|做|生产|出|多少|[一二两三四五六七八九十\d]+)/;
const RATE_BEFORE = /(?:有|哪|那|这|某)$/;
/** "within a week" commits to a time; "500 pcs a week" is a rate that Chinese writes as 每周. */
const COMMITS =
  /(?:\b(?:in|within|about|around|after|for|takes?|need|over|under|than|least|half|wait|another|almost|nearly|roughly|approximately|only|just|be|is))\s$/i;

/** Two things just named: 黑白(两色), 左右(两边), 帆布和皮革(两种). */
const NAMED_PAIR = /(?:[黑白红蓝绿黄灰粉棕紫橙金银]{2}|前后|左右|上下|内外|正反|长短|大小|[和跟与及][^\s\d,，、;。]{1,8})$/;

/**
 * Exact decimal or calendar equals: 半斤 is 250 g, 半年 is six months. Not inches, and not working
 * days or hours, where a converted figure is a different promise.
 */
const BASE: Record<string, [base: string, factor: Rat]> = {
  mm: ['mm', ONE], cm: ['mm', rat(10)], m: ['mm', rat(1000)], km: ['mm', rat(1_000_000)],
  mg: ['mg', ONE], g: ['mg', rat(1000)], kg: ['mg', rat(1_000_000)], t: ['mg', rat(1_000_000_000)],
  ml: ['ml', ONE], l: ['ml', rat(1000)], day: ['day', ONE], week: ['day', rat(7)], month: ['month', ONE], year: ['month', rat(12)],
};

const pad = (n: number | string): string => String(n).padStart(2, '0');
const HAN_IDIOMS = new Map<string, [string, ...string[]][]>();
for (const idiom of ZH_IDIOMS) {
  const key = idiom[0].charAt(0);
  HAN_IDIOMS.set(key, [...(HAN_IDIOMS.get(key) ?? []), idiom]);
}

const isDigit = (c: string): boolean => c >= '0' && c <= '9';
const isLetter = (c: string): boolean => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z');
const HAN_START = new Set('零一二两三四五六七八九十'.split(''));
const HAN_SPECIAL = new Set('月俩仨全纯真完头上下早晚中凌傍今明第百千数几好过近超破成每半对周星礼这前那欧美英潘人港澳加新台日韩越卢泰加双国买多大另黑统唯万之单同任逐专不接丢'.split(''));

interface Quantity {
  nums: { start: number; end: number; value: Rat }[];
  end: number;
  unit: Unit | null;
  num: Num;
  prefixed: boolean;
  unitWord: string;
}

/** Everything number-like in the text, including things that are probably not quantities. */
export function scan(text: string, locale: Locale): Scanned[] {
  const s = normalize(text);
  const zh = locale === 'zh';
  const found: Scanned[] = [];
  let quoteOpen = false;
  let curlyOpen = false;
  /** "10 S, 20 M, 30 L" is a size breakdown, not metres and litres. */
  const sizeContext =
    new Set(s.match(/(?<![A-Za-z0-9])(?:XS|S|M|L|XL|X{2,4}L|\dXL)(?![A-Za-z])/g) ?? []).size >= 2 ||
    new Set(s.match(/(?<![A-Za-z])(?:XS|S|M|L|XL|X{2,4}L)(?![A-Za-z])/g) ?? []).size >= 3;

  const clothContext = /[布料卷匹]/.test(s);

  function push(
    kind: FigureKind, key: string, start: number, end: number, display: string,
    extra: { tier?: Tier; alts?: string[]; parts?: string[]; ordinal?: boolean } = {},
  ): void {
    let e = end;
    while (e > start && s.charAt(e - 1) === ' ') e--;
    const figure: Figure = { kind, raw: text.slice(start, e), start, end: e, key: `${kind}:${key}`, display };
    const entry: Scanned = { figure, tier: extra.tier ?? 'strong', alts: extra.alts ?? [] };
    if (extra.parts) entry.parts = extra.parts;
    if (extra.ordinal) entry.ordinal = true;
    found.push(entry);
  }
  const hide = (value: string, start: number, end: number): void =>
    push('number', value, start, end, value, { tier: 'hidden' });

  const hanValue = (t: string): Rat | null => {
    if (t === '') return null;
    if (/^\d/.test(t)) return parseRat(t);
    if (t.length === 4 && !/[十百千]/.test(t)) return parseRat([...t].map((c) => HAN_DIGIT[c] ?? 0).join(''));
    return readChinese(t, 0)?.vals[0] ?? null;
  };
  const hanInt = (t: string | undefined): number => (t === undefined ? 0 : Number(hanValue(t)?.n ?? 0n));

  // ---------------------------------------------------------------- dates and times

  function pushDate(y: number, m: number, d: number, start: number, end: number, tier: Tier = 'strong'): void {
    const year = y > 0 ? (y < 100 ? 2000 + y : y) : 0;
    const body = m === 0 ? `xx-${pad(d)}` : d === 0 ? (year ? pad(m) : `${pad(m)}-xx`) : `${pad(m)}-${pad(d)}`;
    const key = year ? `${year}-${body}` : body;
    push('date', key, start, end, key.replace('-xx', '').replace('xx-', 'day '), { tier });
  }

  function pushTime(hour: number, minute: number, known: boolean, start: number, end: number, extra: string[] = []): void {
    const key = `T${pad(hour)}:${pad(minute)}`;
    const alts = [...extra];
    if (!known && hour < 12) alts.push(`date:T${pad(hour + 12)}:${pad(minute)}`);
    push('date', key, start, end, key.slice(1), { alts });
  }

  function chineseDate(i: number): number {
    const months = at(RE.zhMonths, s, i);
    if (months) {
      const a = hanInt(months[1]);
      const b = hanInt(months[2]);
      if (a >= 1 && b >= 1 && a <= 12 && b <= 12) {
        const second = i + months[0].lastIndexOf(months[2] ?? '');
        pushDate(0, a, 0, i, i + (months[1] ?? '').length);
        // The second half can carry a day (3月到4月5日 never reaches here), so rescan it.
        return second;
      }
    }
    const m = at(RE.zhDate, s, i);
    if (m) {
      const month = hanInt(m[2]);
      const day = hanInt(m[3]);
      const to = hanInt(m[4]);
      if (month >= 1 && month <= 12 && day <= 31 && to <= 31) {
        const end = i + m[0].length;
        if (to > 0 && day > 0) {
          const second = end - (/(?:\d{1,2}|[一二三四五六七八九十]{1,3})\s?[日号]$/.exec(m[0])?.[0].length ?? 0);
          const firstEnd = s.slice(i, second).replace(/\s?[-~至到]\s?$/, '').length + i;
          pushDate(hanInt(m[1]), month, day, i, firstEnd);
          pushDate(hanInt(m[1]), month, to, second, end);
          return end;
        }
        if (to > 0) {
          // 3月到15号: month, then a separate day.
          const head = /^.*?月(?:份)?/.exec(m[0])?.[0].length ?? m[0].length;
          pushDate(hanInt(m[1]), month, 0, i, i + head);
          return i + head;
        }
        pushDate(hanInt(m[1]), month, day, i, end);
        return end;
      }
    }
    const y = at(RE.zhYear, s, i);
    if (y) {
      const value = hanInt(y[1]);
      push('date', String(value), i, i + y[0].length, String(value), { alts: [`number:${value}`] });
      return i + y[0].length;
    }
    return 0;
  }

  function chineseClock(i: number): number {
    const m = at(RE.zhClock, s, i);
    if (!m) return 0;
    const hour = m[2] === '两' ? 2 : hanInt(m[2]);
    const end = i + m[0].length;
    const next = s.slice(end, end + 3);
    const explicit = m[1] !== undefined || /[钟整半刻分]$/.test(m[0]);
    if (hour > 24 || (!explicit && !/^(?:之?前|之?后|以前|以后|左右|开|到|见|下班|上班|发|出)/.test(next))) return 0;
    if (/^[%个]/.test(next) || /\.\d$/.test(m[0])) return 0;
    const minute = m[3] ? 30 : m[4] ? (m[4] === '一' ? 15 : 45) : hanInt(m[5]);
    if (minute > 59) return 0;
    const period = m[1] ?? '';
    const pm = /下午|晚|傍/.test(period) || (period === '中午' && hour < 11);
    const h = pm && hour < 12 ? hour + 12 : /晚/.test(period) && hour === 12 ? 0 : /凌晨/.test(period) && hour === 12 ? 0 : hour % 24;
    pushTime(h, minute, period !== '', i, end);
    return end;
  }

  const isMonthWord = (word: string, start: number, withDay: boolean): boolean => {
    const lower = word.toLowerCase();
    if (/^[A-Z]/.test(word)) {
      if (lower !== 'may' || withDay) return true;
    } else if (withDay) return true;
    else if (lower !== 'may' && lower !== 'march' && lower !== 'mar' && lower.length > 3) return true;
    return /\b(?:in|by|of|until|till|before|after|from|since|early|mid|late|end|this|next|last|to|and|or|during|for)[\s-]$|[-/]$/i.test(s.slice(Math.max(0, start - 8), start));
  };

  const dayIsQuantity = (end: number): boolean =>
    counterAt(s, end) || at(RE.enMeasure, s, end) !== null || at(RE.percent, s, end) !== null || at(RE.enMoney, s, end) !== null ||
    /^(?:[.,]\d|\s?(?:k|hundred|thousand|dozen|x\s?\d)(?![A-Za-z]))/i.test(s.slice(end, end + 10));

  function englishMonthFirst(i: number): number {
    const m = at(RE.enMonthDay, s, i);
    if (m && isMonthWord(m[1] ?? '', i, true)) {
      let end = i + m[0].length;
      if (m[3] || !dayIsQuantity(end)) {
        const month = Number(MONTHS[(m[1] ?? '').slice(0, 3).toLowerCase()]);
        const day = Number(m[2]);
        const between = /\bbetween\s$/i.test(s.slice(Math.max(0, i - 9), i));
        const r = at(between ? RE.enDayAnd : RE.enDayRange, s, end);
        const second = r && !dayIsQuantity(end + r[0].length) ? r : null;
        const firstEnd = end;
        if (second) end += second[0].length;
        const lastEnd = end;
        const y = at(RE.enYear, s, end);
        const year = y && !counterAt(s, end + y[0].length) ? Number(y[1]) : 0;
        if (year && y) end += y[0].length;
        if (second) {
          const start2 = firstEnd + second[0].search(/\d/);
          pushDate(year, month, day, i, firstEnd);
          pushDate(year, month, Number(second[1]), start2, year ? end : lastEnd);
        } else pushDate(year, month, day, i, end);
        return end;
      }
    }
    const alone = at(RE.enMonth, s, i);
    if (alone && isMonthWord(alone[1] ?? '', i, false)) {
      const month = Number(MONTHS[(alone[1] ?? '').slice(0, 3).toLowerCase()]);
      let end = i + (alone[1] ?? '').length;
      const y = at(RE.enYear, s, end);
      const year = y && !counterAt(s, end + y[0].length) ? Number(y[1]) : 0;
      if (year && y) end += y[0].length;
      pushDate(year, month, 0, i, end);
      return end;
    }
    return 0;
  }

  function englishDayFirst(i: number): number {
    const m = at(RE.enDayMonth, s, i);
    if (!m) return 0;
    const word = m[5] ?? '';
    if (!m[2] && !m[4] && !/^[A-Z]/.test(word)) return 0;
    const month = Number(MONTHS[word.slice(0, 3).toLowerCase()]);
    let end = i + m[0].length;
    const y = at(RE.enYear, s, end);
    const year = y ? Number(y[1]) : 0;
    if (y) end += y[0].length;
    if (m[3]) {
      const firstEnd = i + (m[1] ?? '').length + (m[2] ?? '').length;
      const start2 = firstEnd + s.slice(firstEnd, end).search(/\d/);
      pushDate(year, month, Number(m[1]), i, firstEnd);
      pushDate(year, month, Number(m[3]), start2, end);
    } else pushDate(year, month, Number(m[1]), i, end);
    return end;
  }

  /** 15/03, 3/4, 30/70. Returns 0 when the slash is just "or" (30/35天). */
  function slash(i: number): number {
    const m = at(RE.slashDate, s, i);
    if (!m) return 0;
    const a = Number(m[1]);
    const b = Number(m[2]);
    const end = i + m[0].length;
    if (m[3]) {
      const year = Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3]);
      if (a > 12 && a <= 31 && b >= 1 && b <= 12) pushDate(year, b, a, i, end);
      else if (b > 12 && b <= 31 && a >= 1 && a <= 12) pushDate(year, a, b, i, end);
      else if (a >= 1 && b >= 1 && a <= 12 && b <= 12) push('date', `${year}-${a}/${b}?`, i, end, `${a}/${b}/${year}`);
      else return 0;
      return end;
    }
    if (a + b === 100 && a > 0 && b > 0) {
      pushSplit(a, b, i, end);
      return end;
    }
    if (/^\s?%/.test(s.slice(end, end + 2))) return 0;
    if (counterAt(s, end) || at(RE.enMeasure, s, end) || at(RE.zhMeasure, s, end) || at(RE.zhMoney, s, end) || at(RE.inch, s, end)) return 0;
    if (a < 1 || b < 1) return 0;
    if (a > 12 && a <= 31 && b <= 12) {
      pushDate(0, b, a, i, end);
      return end;
    }
    if (b > 12 && b <= 31 && a <= 12) {
      pushDate(0, a, b, i, end);
      return end;
    }
    if (a > 12 || b > 12) return 0;
    // Both could be the month. Only a verbatim copy, or a Chinese month-first reading, is safe.
    const verbatim = `date:${a}/${b}?`;
    const dates = zh ? [`date:${pad(a)}-${pad(b)}`] : [];
    const fraction = a < b && [2, 3, 4, 8].includes(b) && !/^0|\/0/.test(m[0]);
    if (fraction) push('number', str(rat(a, b)), i, end, `${a}/${b}`, { alts: [verbatim, ...dates] });
    else push('date', `${a}/${b}?`, i, end, `${a}/${b}`, { alts: dates });
    return end;
  }

  /** The bare amounts of 满1000减100. */
  const spending = new Set<number>();
  for (const m of s.matchAll(RE.spend)) {
    for (const n of s.slice(m.index, m.index + m[0].length + 1).matchAll(/\d[\d,.]*/g)) spending.add(m.index + n.index);
  }

  function pushSplit(a: number, b: number, start: number, end: number): void {
    push('number', `${a}/${b}`, start, end, `${a}/${b}`, { parts: [`percent:${a}`, `percent:${b}`] });
  }

  // ---------------------------------------------------------------- quantities

  const gsmContext = (start: number): boolean => /(?:克重|gsm)[^\d]{0,6}$/i.test(s.slice(Math.max(0, start - 12), start));

  /** Reads a unit at p. Returns the unit, where it ends, and an amount to add (两个半月 adds 0.5). */
  function readUnit(p: number, value: Rat, start: number): { unit: Unit; end: number; word: string; plus?: Rat } | null {
    const half = at(RE.geHalf, s, p);
    if (half) {
      const c = half[1] === '月' ? 'month' : /小时|钟头/.test(half[1] ?? '') ? 'hour' : 'week';
      return { unit: { k: 'measure', c, f: ONE }, end: p + half[0].length, word: half[1] ?? '', plus: HALF };
    }
    let q = p;
    const pct0 = at(RE.percent, s, q);
    if (pct0) return { unit: { k: 'percent' }, end: q + pct0[0].length, word: '%' };
    const approx = at(RE.approx, s, q);
    if (approx) q += approx[0].length;
    const pct = approx ? at(RE.percent, s, q) : null;
    if (pct) return { unit: { k: 'percent' }, end: q + pct[0].length, word: '%' };

    const c = s.charAt(q) === ' ' ? s.charAt(q + 1) : s.charAt(q);
    const skip = s.charAt(q) === ' ' ? 1 : 0;
    const rest = s.slice(q + skip + 1, q + skip + 5);
    const guarded = (word: string, after: string): boolean => ZH_UNIT_GUARD[word]?.test(after) === true;
    if (c === '折' && !guarded('折', rest) && !lt(rat(100), value)) return { unit: { k: 'zhe' }, end: q + skip + 1, word: '折' };
    if (c === '成' && !guarded('成', rest) && !lt(rat(100), value)) return { unit: { k: 'cheng' }, end: q + skip + 1, word: '成' };
    if (c === '号' && !guarded('号', rest)) return { unit: { k: 'day' }, end: q + skip + 1, word: '号' };
    if (c === '日' && !/^(?:之?内|以内|游)/.test(rest) && !/^[元币]/.test(rest)) return { unit: { k: 'day' }, end: q + skip + 1, word: '日' };
    if (c === '年' && !guarded('年', rest)) return { unit: { k: 'year' }, end: q + skip + 1, word: '年' };
    if (c === '码' && !guarded('码', rest)) return { unit: { k: 'ma' }, end: q + skip + 1, word: '码' };

    if (isHan(c) || c === '°' || c === '℃' || c === '℉' || c === '㎡') {
      const money = at(RE.zhMoney, s, q);
      if (money && !guarded(money[1] ?? '', s.slice(q + money[0].length, q + money[0].length + 4))) {
        const unit = ZH_MONEY.get(money[1] ?? '');
        if (unit) return { unit, end: q + money[0].length, word: money[1] ?? '' };
      }
      const mao = at(RE.mao, s, q);
      if (mao) return { unit: { k: 'money', c: 'CNY', f: rat(1, 10) }, end: q + mao[0].length, word: '毛' };
      const m = at(RE.zhMeasure, s, q);
      if (m && !guarded(m[1] ?? '', s.slice(q + m[0].length, q + m[0].length + 4))) {
        let unit = ZH_MEASURE.get((m[1] ?? '').toLowerCase());
        if (unit?.k === 'measure' && unit.c === 'g' && gsmContext(start)) unit = { k: 'measure', c: 'gsm', f: ONE };
        // 40尺柜 is the 40-foot container, not 40 Chinese feet.
        if (m[1] === '尺' && /^(?:高|平|冻|货|集装|标准|大|小|整)?(?:柜|箱)/.test(s.slice(q + m[0].length, q + m[0].length + 5))) unit = { k: 'measure', c: 'ft', f: ONE };
        if (unit) return { unit, end: q + m[0].length, word: m[1] ?? '' };
      }
      // 10多个月 / 两个多月: the 多 sits after 个.
      const more = /^\s?个[多来](月|星期|礼拜|小时|钟头)/.exec(s.slice(q, q + 6));
      if (more) {
        const w = more[1] ?? '';
        return { unit: { k: 'measure', c: w === '月' ? 'month' : /小时|钟头/.test(w) ? 'hour' : 'week', f: ONE }, end: q + more[0].length, word: w };
      }
      if (ZH_COUNTERS.has(c)) return { unit: COUNT, end: q, word: c };
      return null;
    }
    const inch = at(RE.inch, s, q);
    if (inch && !(inch[0].includes('"') && quoteOpen) && !(inch[0].includes('”') && curlyOpen)) {
      return { unit: { k: 'measure', c: 'inch', f: ONE }, end: q + inch[0].length, word: '"' };
    }
    const money = at(RE.enMoney, s, q);
    if (money && !(/[$€£¥]$/.test(money[0]) && /^\s?\d/.test(s.slice(q + money[0].length, q + money[0].length + 2)))) {
      const unit = EN_MONEY.get((money[1] ?? '').toLowerCase());
      if (unit) return { unit, end: q + money[0].length, word: money[1] ?? '' };
    }
    q += at(RE.moreTime, s, q)?.[0].length ?? 0;
    const m = at(RE.enMeasure, s, q);
    if (m) {
      const word = m[1] ?? '';
      const end = q + m[0].length;
      const lower = word.toLowerCase();
      const sizeLetter = sizeContext && (word === 'L' || word === 'M');
      const hyphenWord = word.length === 1 && /^-[A-Za-z]/.test(s.slice(end, end + 2));
      // "12 in black" is a dozen black ones, not 12 inches of black.
      const looseIn = lower === 'in' && /\s/.test(m[0]) && !/^(?:\.?\s*(?:$|[,;)*]|x(?![a-z]))|\.|\s(?:wide|long|tall|high|deep|diameter|thick|x\s))/i.test(s.slice(end, end + 10));
      // 3-in-1 is not three inches.
      const nIn1 = lower === 'in' && s.charAt(end) === '-';
      if (!sizeLetter && !hyphenWord && !looseIn && !nIn1) {
        let unit = EN_MEASURE.get(lower);
        if (unit?.k === 'measure' && unit.c === 'g' && gsmContext(start)) unit = { k: 'measure', c: 'gsm', f: ONE };
        if (unit) return { unit, end, word };
      }
    }
    if (counterAt(s, q)) return { unit: COUNT, end: q, word: '' };
    if (sizeContext && /^\s?(?:XS|S|M|L|XL|X{2,4}L|\dXL)(?![A-Za-z])/.test(s.slice(q, q + 7))) return { unit: COUNT, end: q, word: '' };
    return null;
  }

  function readNumber(i: number): Num | null {
    const c = s.charAt(i);
    if (isLetter(c)) return readEnglish(s, i);
    if (HAN_START.has(c)) return readChinese(s, i);
    return readArabic(s, i, zh);
  }

  function readQuantity(i: number): Quantity | null {
    let p = i;
    let prefix: Unit | null = null;
    let prefixWord = '';
    for (let n = 0; n < 2; n++) {
      const m = at(RE.prefix, s, p);
      if (!m) break;
      const word = (m[1] ?? '').toLowerCase();
      const code = MONEY_PREFIX.get(word);
      if (!code) break;
      if (!prefix || prefixWord === '$' || prefixWord === '¥') {
        prefix = { k: 'money', c: code, f: ONE };
        prefixWord = word;
      }
      p += m[0].length;
    }
    if (prefix && !/[\d.一二两三四五六七八九十百]/.test(s.charAt(p))) return null;
    let num = readNumber(p);
    if (!num) return null;
    // $1.5m is million; 1.5m on its own is metres.
    if (prefix && num.style === 'arabic' && !num.mult && /^\s?m(?![A-Za-z0-9])/i.test(s.slice(num.end, num.end + 3))) {
      const million = rat(1_000_000);
      num = { ...num, vals: num.vals.map((v) => mul(v, million)), end: s.indexOf(s.charAt(num.end) === ' ' ? s.charAt(num.end + 1) : s.charAt(num.end), num.end) + 1, mantissa: num.vals[0], mult: million };
    }
    const first = num.vals[0] ?? ONE;
    const last = num.vals[num.vals.length - 1] ?? first;
    let end = num.end;
    let unit: Unit | null = null;
    let word = '';
    let plus: Rat | undefined;
    const u = readUnit(num.end, last, i);
    if (u && prefix) {
      if (u.unit.k === 'money') {
        end = u.end;
        word = u.word;
        unit = prefixWord === '$' || prefixWord === '¥' ? u.unit : prefix;
      } else unit = prefix;
    } else if (u) {
      unit = u.unit;
      end = u.end;
      word = u.word;
      plus = u.plus;
    } else unit = prefix;
    if (num.hidden && num.style === 'han' && (!unit || unit.k === 'count')) unit = null;

    // 3块5 = 3.5, 3块5毛 = 3.5, 3元2角5分 = 3.25
    if (unit?.k === 'money' && unit.c === 'CNY' && (word === '块' || word === '元') && unit.f === ONE && isInt(last)) {
      const t = at(RE.yuanTail, s, end);
      if (t) {
        const after = end + t[0].length;
        const next = s.charAt(after);
        const digits = t[1] ?? '';
        const value = rat(hanInt(digits));
        const oneEach = next === '一' && (ZH_COUNTERS.has(s.charAt(after + 1)) || s.charAt(after + 1) === '米');
        const separate =
          !t[2] && !oneEach &&
          (isDigit(next) || next === '.' || next in HAN_DIGIT || /[十百千万天月年%折周]/.test(next) || counterAt(s, after) || at(RE.zhMeasure, s, after) !== null || at(RE.enMeasure, s, after) !== null || at(RE.zhMoney, s, after) !== null);
        if (!separate) {
          plus = digits.length === 2 && !t[2] ? mul(value, rat(1, 100)) : mul(value, rat(1, 10));
          end = after;
          const fen = t[2] ? at(RE.fenTail, s, end) : null;
          if (fen) {
            plus = add(plus, rat(hanInt(fen[1]), 100));
            end += fen[0].length;
          }
        }
      }
    }
    // 九毛九 is 0.99.
    if (word === '毛' && isInt(last)) {
      const t = at(RE.maoTail, s, end);
      if (t && !counterAt(s, end + 1) && !at(RE.zhMeasure, s, end + 1)) {
        plus = rat(hanInt(t[0]), 10);
        end += 1;
      }
    }
    // 一米五 is 1.5 m.
    if (unit?.k === 'measure' && word === '米' && isInt(last)) {
      const t = at(RE.metreTail, s, end);
      const after = end + 1;
      if (t && !counterAt(s, after) && !at(RE.zhMeasure, s, after) && !at(RE.enMeasure, s, after) && !at(RE.percent, s, after)) {
        plus = rat(hanInt(t[0]), 10);
        end = after;
      }
    }
    if (unit?.k === 'count') {
      // The counting word itself is not part of the figure, unless 半 follows it.
      const h = ZH_COUNTERS.has(word) && s.charAt(end) === word ? at(RE.countHalf, s, end + 1) : null;
      const en = word === '' ? at(RE.enCountHalf, s, end) : null;
      if (h || en) {
        plus = HALF;
        end += h ? 2 : (en?.[0].length ?? 0);
      }
    } else if (!plus && unit) {
      const h = word !== '' && isHan(word.charAt(0)) ? at(RE.halfTail, s, end) : at(RE.enHalfTail, s, end);
      if (h) {
        plus = HALF;
        end += h[0].length;
      }
    }
    const nums = num.vals.map((value, n) => ({
      start: n === 0 ? i : (num.split ?? i),
      end: n === num.vals.length - 1 ? end : (num.split ?? end),
      value: plus && n === num.vals.length - 1 ? add(value, plus) : value,
    }));
    return { nums, end, unit, num, prefixed: prefix !== null, unitWord: word };
  }

  function emit(value: Rat, start: number, end: number, unit: Unit | null, q: Quantity, inferred: boolean): void {
    const bareNumber = `number:${str(value)}`;
    const alts: string[] = inferred ? [bareNumber] : [];
    const one = eq(value, ONE);
    const { num } = q;
    let tier: Tier = num.weak ? 'weak' : num.hidden ? 'hidden' : 'strong';
    if (!unit || unit.k === 'count') {
      const counted = unit?.k === 'count' || counterAt(s, q.end);
      if (num.style === 'arabic' && one && counted) tier = 'weak';
      if (num.bare && num.style !== 'arabic') {
        const next = s.charAt(num.end);
        if (one) tier = counted && !num.article && !ONE_IDIOM.test(s.slice(start, start + 6)) && !/[上下前后这那每同另某任哪]/.test(s.charAt(start - 1)) ? 'weak' : 'hidden';
        else if (num.style === 'han' && !counted && isHan(next)) tier = 'hidden';
      } else if (num.style === 'han' && !counted && s.slice(start, num.end) === '十' && isHan(s.charAt(num.end))) tier = 'hidden';
      if (eq(value, HALF) && tier === 'strong') alts.push('percent:50');
      if (num.dozen && one === false && eq(value, rat(12))) alts.push('measure:per:dozen');
      if (spending.has(start)) alts.push(`money:CNY:${str(value)}`);
      // 黑白两色, 帆布和皮革两种材质: the two are named already, so "two" may go.
      if (tier === 'strong' && num.bare && num.style === 'han' && eq(value, rat(2)) && NAMED_PAIR.test(s.slice(Math.max(0, start - 12), start)) && /^(?:种|款|色|个颜色|类|项|面|边|侧|层|头|方)/.test(s.slice(num.end, num.end + 3))) tier = 'weak';
      if (/^[支]/.test(s.slice(num.end, num.end + 1))) alts.push(`code:${str(value)}S`);
      push('number', str(value), start, end, pretty(value), { tier, alts });
      return;
    }
    switch (unit.k) {
      case 'money': {
        const amount = mul(value, unit.f);
        const symbol = SYMBOL[unit.c];
        push('money', `${unit.c}:${str(amount)}`, start, end, symbol ? `${symbol}${pretty(amount)}` : `${unit.c} ${pretty(amount)}`, { tier: num.article ? 'weak' : 'strong', alts });
        return;
      }
      case 'percent': {
        if (q.unitWord === '%' && s.charAt(q.end - 1) === '点') alts.push(bareNumber);
        // "80% of the original price" is how some translators write 八折.
        if (/^\s?of\s(?:the\s|our\s|its\s)?(?:(?:original|list|retail|regular|normal|full|current|quoted|unit)\s)?price/i.test(s.slice(end, end + 40))) {
          alts.push(`zhe:${str(sub(rat(100), value))}`);
        }
        if (eq(value, rat(50))) alts.push('number:0.5');
        push('percent', str(value), start, end, `${pretty(value)}%`, { tier: num.article ? 'weak' : 'strong', alts });
        return;
      }
      case 'zhe': {
        const off = lt(value, rat(10)) ? sub(rat(100), mul(value, rat(10))) : sub(rat(100), value);
        push('percent', str(off), start, end, `${pretty(off)}% off`, { alts: [`zhe:${str(off)}`] });
        return;
      }
      case 'cheng':
        {
        // 九五成新 is 95% new.
        const share = lt(value, rat(11)) ? mul(value, rat(10)) : value;
        push('percent', str(share), start, end, `${pretty(share)}%`);
        return;
      }
      case 'year': {
        if (isInt(value) && value.n >= 1900n && value.n <= 2100n) push('date', str(value), start, end, str(value), { alts: [bareNumber] });
        else pushMeasure('year', value, start, end, tier, alts);
        return;
      }
      case 'day': {
        const after = s.slice(end, end + 8);
        const before = s.slice(Math.max(0, start - 8), start);
        const label =
          q.unitWord === '号' &&
          (/^(?:色|线|楼|厂|仓|柜|款|码|机|板|样|尼龙|树脂|金属|门|针|[A-Za-z])|拉链|拉头|拉片/.test(after) || /(?:YKK|SBS|拉链|色|款|柜|仓|楼|#)\s?$/.test(before));
        if (!label && isInt(value) && value.n >= 1n && value.n <= 31n) push('date', `xx-${pad(str(value))}`, start, end, `day ${str(value)}`);
        else push('number', str(value), start, end, pretty(value));
        return;
      }
      case 'ma': {
        const yards = `measure:yd:${str(value)}`;
        // 42码 is a shoe size. Reading it as yards needs a big number or fabric in the message.
        const maybeYards = lt(rat(50), value) || clothContext;
        const cloth = /^\s?(?:布|面料|料|帆布|棉|皮)/.test(s.slice(end, end + 4));
        if (cloth) push('measure', `yd:${str(value)}`, start, end, `${pretty(value)} yd`);
        else push('number', str(value), start, end, pretty(value), { alts: [`code:EU${str(value)}`, ...(maybeYards ? [yards] : [])] });
        return;
      }
      case 'measure': {
        const amount = mul(value, unit.f);
        const time = ['day', 'week', 'month', 'year', 'hour'].includes(unit.c);
        const before = s.slice(Math.max(0, start - 15), start);
        if (one && num.article) tier = !time || COMMITS.test(before) ? 'strong' : 'weak';
        if (one && num.style === 'han' && time && (RATE_AFTER.test(s.slice(end, end + 5)) || RATE_BEFORE.test(before))) tier = 'weak';
        if (one && num.article && unit.c === 'second') tier = 'hidden';
        if (one && unit.per) alts.push(`measure:per:${unit.per}`);
        if (unit.c === 'g' && (FABRIC.test(s.slice(end, end + 16)) || FABRIC.test(before.slice(-8)))) alts.push(`measure:gsm:${str(amount)}`);
        if (unit.c === 'deg') alts.push(`measure:degC:${str(amount)}`);
        if (unit.c === 'lb' && /^pounds?$/i.test(q.unitWord)) alts.push(`money:GBP:${str(amount)}`);
        const below = unit.c.startsWith('deg') && /(?:零下|负|minus\s|(?:^|[\s(,，。:])-)$/i.test(before);
        pushMeasure(unit.c, below ? sub(rat(0), amount) : amount, start, end, tier, below ? [] : alts);
        return;
      }
    }
  }

  function pushMeasure(c: string, value: Rat, start: number, end: number, tier: Tier, alts: string[]): void {
    const label = UNIT_LABEL[c];
    const name = label ? (eq(value, ONE) ? label[0] : label[1]) : c;
    const base = BASE[c];
    if (base) alts = [...alts, `equal:${base[0]}:${str(mul(value, base[1]))}`];
    push('measure', `${c}:${str(value)}`, start, end, name.startsWith('°') ? `${pretty(value)}${name}` : `${pretty(value)} ${name}`, { tier, alts });
  }

  /** 30x20x15cm. The order of the sides matters, so the whole thing is one figure. */
  function dimensions(first: Quantity, i: number): number {
    const labelled = RE.dimStart.test(s.slice(Math.max(0, i - 4), i));
    const list = [first];
    let end = first.end;
    while (list.length < 4) {
      const link = at(RE.dim, s, end) ?? (labelled ? at(RE.dimZh, s, end) : null);
      if (!link) break;
      const next = end + link[0].length;
      if (!/[\d.一二三四五六七八九十]/.test(s.charAt(next))) break;
      const q = readQuantity(next);
      if (!q || q.nums.length > 1 || q.num.hidden || (q.unit && q.unit.k !== 'measure' && q.unit.k !== 'count')) break;
      list.push(q);
      end = q.end;
    }
    if (list.length < 2) return 0;
    const units = list.map((q) => (q.unit?.k === 'measure' ? q.unit : null));
    for (let n = units.length - 2; n >= 0; n--) units[n] ??= units[n + 1] ?? null;
    for (let n = 1; n < units.length; n++) units[n] ??= units[n - 1] ?? null;
    const values = list.map((q, n) => mul(q.nums[0]?.value ?? ONE, units[n]?.f ?? ONE));
    const names = units.map((u) => u?.c ?? '');
    const same = names.every((n) => n === names[0]);
    const unit = names[0] ?? '';
    const parts = values.map((v, n) => (names[n] ? `measure:${names[n]}:${str(v)}` : `number:${str(v)}`));
    const joined = values.map(str).join('x');
    if (same && unit) push('measure', `${unit}:${joined}`, i, end, `${values.map(pretty).join(' × ')} ${UNIT_LABEL[unit]?.[1] ?? unit}`, { parts });
    else if (same) push('number', joined, i, end, values.map(pretty).join(' × '), { parts });
    else push('measure', `mixed:${values.map((v, n) => str(v) + (names[n] ?? '')).join('x')}`, i, end, values.map((v, n) => `${pretty(v)} ${names[n] ?? ''}`).join(' × '), { parts });
    return end;
  }

  function quantity(i: number): number {
    const q = readQuantity(i);
    if (!q) return 0;
    const { num } = q;
    // 600D, 210T, 19a: a digit glued to letters we do not know is a code.
    if (num.style === 'arabic' && !num.mult && !q.prefixed && (!q.unit || q.unit.k === 'count') && !counterAt(s, num.end)) {
      const code = digitCode(i, num.end);
      if (code) return code;
    }
    if (num.style === 'arabic' && !q.unit && /^0\d{2,}$/.test(s.slice(i, num.end))) {
      const raw = s.slice(i, num.end);
      push('code', raw, i, num.end, raw);
      return num.end;
    }
    if (q.nums.length === 1 && !num.hidden && (!q.unit || q.unit.k === 'measure' || q.unit.k === 'count')) {
      const dim = dimensions(q, i);
      if (dim) return dim;
    }

    const between = /(?:\bbetween\s|在)$/i.test(s.slice(Math.max(0, i - 9), i));
    const link = q.nums.length === 1 && !num.article ? at(between ? RE.rangeAnd : RE.range, s, q.end) : null;
    if (link && q.unit?.k !== 'count') {
      const start2 = q.end + link[0].length;
      const c = s.charAt(start2);
      const starts = isDigit(c) || c === '.' || HAN_START.has(c) || isLetter(c) || '$€£¥½¼¾'.includes(c);
      const q2 = starts && c !== '' ? readQuantity(start2) : null;
      const code2 = q2 && q2.num.style === 'arabic' && !q2.unit && !q2.num.mult && isLetter(s.charAt(q2.num.end));
      const dims2 = q2 && at(RE.dim, s, q2.end) !== null && /\d/.test(s.slice(q2.end, q2.end + 5));
      if (q2 && !code2 && !dims2 && !q2.num.article && q2.nums.length === 1 && !(q2.num.hidden && !q2.unit)) {
        let v1 = q.nums[0]?.value ?? ONE;
        const v2 = q2.nums[0]?.value ?? ONE;
        // 3-5万 is 30,000 to 50,000; 5000-1万 is 5,000 to 10,000.
        if (!num.mult && q2.num.mult && q2.num.mantissa && lt(v1, q2.num.mantissa) && !q.unit) v1 = mul(v1, q2.num.mult);
        let u1: Unit | null = q.unit;
        let u2 = q2.unit;
        let inferred1 = false;
        let inferred2 = false;
        if (!u1 && u2 && u2.k !== 'count') {
          u1 = u2;
          inferred1 = true;
        } else if (u1?.k === 'money' && q.prefixed && !u2 && !counterAt(s, q2.end)) {
          u2 = u1;
          inferred2 = true;
        } else if (!u1 && u2) u1 = u2;
        const shared: Quantity = { ...q, unit: u1, unitWord: inferred1 ? q2.unitWord : q.unitWord, end: inferred1 || u1?.k === 'count' ? q2.end : q.end };
        const n1 = q.nums[0];
        if (n1) {
          // A digit in a range is always a quantity, so it is never treated as an idiom.
          const strict: Quantity = { ...shared, num: { ...num, bare: false, hidden: false } };
          if (eq(v1, ONE) && u1?.k !== 'count') strict.num.style = 'arabic';
          emit(v1, n1.start, n1.end, u1, strict, inferred1);
        }
        const n2 = q2.nums[0];
        if (n2) emit(v2, n2.start, n2.end, u2, { ...q2, unit: u2, num: { ...q2.num, bare: false } }, inferred2);
        return rate(q2, u2) || q2.end;
      }
    }
    q.nums.forEach((n, index) => {
      emit(n.value, n.start, n.end, q.unit, q, q.nums.length > 1 && index === 0 && q.unit !== null && q.unit.k !== 'count');
    });
    return rate(q, q.unit) || Math.max(q.end, i + 1);
  }

  /** The "/kg" in "¥35/kg". A price per jin and a price per kg are different prices. */
  function rate(q: Quantity, unit: Unit | null): number {
    if (unit?.k !== 'money') return 0;
    return perUnit(q.end);
  }

  function perUnit(p: number): number {
    const m = at(RE.per, s, p);
    if (!m) return 0;
    const word = (m[1] ?? '').toLowerCase();
    const start = p + (m[0].length - m[0].trimStart().length);
    const end = p + m[0].length;
    if (/^(?:打|dozen|doz|dz)$/.test(word)) {
      push('measure', 'per:dozen', start, end, 'per dozen', { alts: ['number:12'] });
      return end;
    }
    if (word === '码') {
      push('measure', 'per:yd', start, end, 'per yard', { tier: 'weak' });
      return end;
    }
    const unit = ZH_MEASURE.get(word) ?? EN_MEASURE.get(word);
    if (unit?.k !== 'measure' || !unit.per) return 0;
    push('measure', `per:${unit.per}`, start, end, `per ${unit.per}`);
    return end;
  }

  // ---------------------------------------------------------------- codes

  const isWordChar = (c: string): boolean => isLetter(c) || isDigit(c);

  /** The last run read. Remembering it keeps a-b-c-d-... linear. */
  let run = { start: 0, end: 0, digit: -1 };

  /** End of a run like BP-2201-BK. Separators count only between word characters. */
  function tokenEnd(i: number): number {
    if (i >= run.start && i < run.end) return run.end;
    let p = i;
    let digit = -1;
    while (p < s.length) {
      const c = s.charAt(p);
      if (isWordChar(c)) {
        if (isDigit(c)) digit = p;
        p++;
      }
      else if ((c === '-' || c === '_') && isWordChar(s.charAt(p + 1))) p++;
      else if (c === '.' && isDigit(s.charAt(p - 1)) && isDigit(s.charAt(p + 1))) p++;
      else break;
    }
    run = { start: i, end: p, digit };
    return p;
  }

  function pushCode(start: number, end: number, key?: string, alts: string[] = []): number {
    const raw = s.slice(start, end);
    push('code', key ?? raw.toUpperCase(), start, end, raw, { alts });
    return end;
  }

  function digitCode(i: number, numEnd: number): number {
    const next = s.charAt(numEnd);
    if (isLetter(next)) {
      const letters = /^[A-Za-z]+/.exec(s.slice(numEnd, numEnd + 30))?.[0] ?? '';
      if (sizeContext && /^(?:XS|S|M|L|XL)$/.test(letters)) return 0;
      if (/^[a-z]{3,}$/.test(letters) || EN_COUNTERS.has(letters.toLowerCase())) return 0;
      let end = numEnd + letters.length;
      // 600D-900D is two codes; 2201A-BK is one.
      const full = tokenEnd(i);
      if (!/-\d+(?:\.\d+)?[A-Za-z]/.test(s.slice(end, Math.min(full, end + 12)))) end = Math.max(end, full);
      return pushCode(i, end);
    }
    if (next === '-' && /^-[A-Z]{1,4}\d{0,4}(?![A-Za-z0-9])/.test(s.slice(numEnd, numEnd + 12))) {
      const word = /^-([A-Z]+)/.exec(s.slice(numEnd, numEnd + 6))?.[1]?.toLowerCase() ?? '';
      if (!EN_COUNTERS.has(word) && !EN_MEASURE.has(word)) return pushCode(i, tokenEnd(i));
    }
    return 0;
  }

  function sizeCode(i: number): number {
    const m = at(RE.size, s, i);
    if (!m) return 0;
    const system = (m[1] ?? '').toUpperCase();
    if (!/^[A-Z]{2,3}$/.test(m[1] ?? '') && !/码/.test(m[1] ?? '')) return 0;
    let end = i + m[0].length;
    const glued = m[4] === undefined;
    if (counterAt(s, end) || (/[A-Za-z]/.test(system) && dayIsQuantity(end))) {
      if (!m[0].endsWith('码')) return 0;
    }
    const name = { 欧码: 'EU', 美码: 'US', 英码: 'UK', EUR: 'EU' }[system] ?? system;
    const alts = (v: string): string[] => {
      const n = Number(v);
      const list = n >= 30 && n <= 50 && name === 'EU' ? [`number:${v}`] : [];
      if (system === 'EUR') list.push(`money:EUR:${v}`);
      return list;
    };
    if (glued) {
      while (s.charAt(end - 1) === ' ') end--;
      push('code', `${name}${m[2]}`, i, end, `${name} ${m[2]}`, { alts: alts(m[2] ?? '') });
      return end;
    }
    const firstEnd = i + (/^\D*\d+(?:\.5)?/.exec(m[0])?.[0].length ?? 0);
    const secondStart = i + m[0].lastIndexOf(m[4] ?? '');
    push('code', `${name}${m[2]}`, i, firstEnd, `${name} ${m[2]}`, { alts: alts(m[2] ?? '') });
    push('code', `${name}${m[4]}`, secondStart, end, `${name} ${m[4]}`, { alts: [`number:${m[4]}`] });
    return end;
  }

  function knownCode(i: number): number {
    let m = at(RE.pantone, s, i);
    if (m) {
      const suffix = (m[2] ?? '').toUpperCase();
      push('code', `PANTONE${(m[1] ?? '').toUpperCase()}${suffix}`, i, i + m[0].length, `Pantone ${m[1]}${suffix ? ` ${suffix}` : ''}`);
      return i + m[0].length;
    }
    m = at(RE.oeko, s, i);
    if (m) return pushCode(i, i + m[0].length, 'OEKOTEX100');
    m = at(RE.prop65, s, i);
    if (m) return pushCode(i, i + m[0].length, 'PROP65');
    m = at(RE.aql, s, i);
    if (m) {
      push('code', `AQL${str(parseRat(m[1] ?? '0'))}`, i, i + m[0].length, `AQL ${m[1]}`);
      return i + m[0].length;
    }
    m = at(RE.standard, s, i);
    if (m) {
      push('code', `${m[1]}${m[2]}`.toUpperCase(), i, i + m[0].length, `${m[1]} ${m[2]}`);
      return i + m[0].length;
    }
    m = at(RE.brand, s, i);
    if (m) return pushCode(i, i + m[0].length);
    m = at(RE.xl, s, i);
    if (m) {
      const count = /^\d/.test(m[1] ?? '') ? parseInt(m[1] ?? '2', 10) : (m[1] ?? '').length;
      push('code', `${count}XL`, i, i + m[0].length, `${count}XL`);
      return i + m[0].length;
    }
    m = at(RE.quarterName, s, i);
    if (m) return pushCode(i, i + m[0].length);
    return sizeCode(i);
  }

  // ---------------------------------------------------------------- dispatch by first character

  function letter(i: number): number {
    let m = at(RE.url, s, i);
    if (m) {
      const end = i + m[0].replace(/[.,;:!?)'\]]+$/, '').length;
      const raw = text.slice(i, end);
      push('code', raw, i, end, raw);
      return end;
    }
    m = at(RE.email, s, i);
    if (m) {
      const end = i + m[0].length;
      push('code', text.slice(i, end), i, end, text.slice(i, end));
      return end;
    }
    const month = englishMonthFirst(i);
    if (month) return month;
    m = at(RE.enSeason, s, i);
    if (m) {
      const year = (m[1] ?? '').length === 2 ? `20${m[1]}` : (m[1] ?? '');
      push('date', year, i, i + m[0].length, year, { alts: [`number:${year}`] });
      return i + m[0].length;
    }
    m = at(RE.enWeekday, s, i) ?? at(RE.enWeekdayAbbr, s, i);
    if (m) {
      const n = WEEKDAY_EN.indexOf((m[1] ?? '').slice(0, 3).toLowerCase()) + 1;
      push('date', `W${n}`, i, i + m[0].length, m[0]);
      return i + m[0].length;
    }
    const code = knownCode(i);
    if (code) return code;
    if (at(RE.prefix, s, i)) {
      const q = quantity(i);
      if (q) return q;
    }
    m = at(RE.vagueEn, s, i);
    if (m) return i + m[0].length;
    m = at(RE.quarterWord, s, i);
    if (m) {
      const n = /^(?:first|1)/i.test(m[0]) ? 1 : /^(?:second|2)/i.test(m[0]) ? 2 : /^(?:third|3)/i.test(m[0]) ? 3 : 4;
      push('code', `Q${n}`, i, i + m[0].length, `Q${n}`);
      return i + m[0].length;
    }
    m = at(RE.netDays, s, i);
    if (m) {
      const end = i + m[0].length;
      const second = m[3] === undefined ? end : end - m[3].length;
      for (const [n, from, to] of [[m[1], i, second - (m[2] ?? '').length], [m[3], second, end]] as const) {
        if (n === undefined) continue;
        const days = parseRat(n);
        pushMeasure('day', days, from, to, 'strong', [`number:${str(days)}`]);
      }
      return end;
    }
    m = at(RE.enOrdinalWord, s, i);
    if (m) {
      const n = ORDINALS.indexOf(m[0].toLowerCase()) + 1;
      push('number', String(n), i, i + m[0].length, String(n), { tier: 'hidden', ordinal: n > 1 && !/^-?\s?(?:hand|half|thoughts?)/i.test(s.slice(i + m[0].length, i + m[0].length + 10)) });
      return i + m[0].length;
    }
    m = at(RE.dayOrTwo, s, i);
    if (m) {
      const unit = (m[2] ?? '').toLowerCase();
      const end = i + m[0].length;
      pushMeasure(unit, ONE, i, i + (m[1] ?? '').length, 'strong', []);
      pushMeasure(unit, rat(2), end - (/two$/i.test(m[0]) ? 3 : 1), end, 'strong', []);
      return end;
    }
    m = at(RE.perTime, s, i);
    if (m) {
      push('measure', `${(m[1] ?? '').toLowerCase()}:1`, i, i + m[0].length, m[0], { tier: 'hidden' });
      return i + m[0].length;
    }
    if (/^per\s/i.test(s.slice(i, i + 4))) {
      const per = perUnit(i);
      if (per) return per;
    }
    for (const [re, value] of [[RE.two, '2'], [RE.single, '1'], [RE.triple, '3']] as const) {
      m = at(re, s, i);
      if (m) {
        hide(value, i, i + m[0].length);
        return i + m[0].length;
      }
    }
    if (at(RE.half, s, i)) return englishHalf(i);
    if (readEnglish(s, i)) {
      const q = quantity(i);
      if (q) return q;
    }
    // L30 x W20 x H15 cm
    if (/^[LWHD]\s?[:=]?\s?\d/.test(s.slice(i, i + 4))) {
      const start = i + s.slice(i, i + 5).search(/\d/);
      const first = readQuantity(start);
      const link = first && at(RE.dim, s, first.end);
      if (first && link && isDigit(s.charAt(first.end + link[0].length))) {
        const dim = dimensions(first, start);
        if (dim) return dim;
      }
    }
    const end = tokenEnd(i);
    const token = s.slice(i, end);
    const head = /^[A-Za-z]+/.exec(token)?.[0] ?? '';
    if (run.digit < i) return i + head.length;
    // MOQ500 and size-42 are a word and a number; BP-2201 is a code.
    const glued = head.length < token.length && isDigit(token.charAt(head.length));
    if (/^(?:MOQ|QTY|SIZE|TOTAL|NO|PCS|X|AND|OR|TO|ONLY|ABOUT|PRICE|FOB|EXW|CIF|DDP)$/i.test(head) || (!glued && /^[a-z]+$/.test(head)) || (sizeContext && glued && /^(?:XS|S|M|L|XL)$/.test(head) && /^[A-Z]+\d+$/.test(token))) {
      return i + head.length;
    }
    // "T-shirts-30" and the like: only a token whose letters come in short groups is a code.
    if (/^[A-Z]?[a-z]{2,}-[A-Za-z]/.test(token) || /^T-?shirts?/i.test(token)) return i + head.length;
    return pushCode(i, end);
  }

  function englishHalf(i: number): number {
    const end = i + 4;
    const tail = s.slice(end, end + 24);
    if (/^[a-z]/i.test(tail)) return end;
    const price = /^[\s-](?:price|off)(?![A-Za-z])/i.exec(tail);
    if (price) {
      push('percent', '50', i, end + price[0].length, '50% off', { alts: ['zhe:50', 'number:0.5'] });
      return end + price[0].length;
    }
    const big = readEnglish(s, i);
    if (big) return quantity(i);
    const article = /^(?:\s(?:of\s)?an?\s|[\s-])/i.exec(tail);
    if (article) {
      const unitAt = end + article[0].length;
      const m = at(RE.enMeasure, s, unitAt);
      const unit = m && !/^[\s-]/.test(m[0]) && (m[1] ?? '').length > 2 ? EN_MEASURE.get((m[1] ?? '').toLowerCase()) : undefined;
      if (m && unit?.k === 'measure') {
        pushMeasure(unit.c, mul(HALF, unit.f), i, unitAt + m[0].length, 'strong', []);
        return unitAt + m[0].length;
      }
    }
    const soft =
      /^-[a-z]/i.test(tail) || /^\s(?:a\s)?sizes?\b/i.test(tail) || /^\s(?:zip|sleeves?|lined|lining)\b/i.test(tail) ||
      /^\sof\s(?:the\s|this\s|next\s|last\s)?(?:year|month|20\d\d|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i.test(tail);
    push('number', '0.5', i, end, '1/2', { tier: soft ? 'hidden' : 'strong', alts: ['percent:50'] });
    return end;
  }

  function digit(i: number): number {
    let m = at(RE.long, s, i);
    // Too long to be a quantity. Keep it verbatim.
    if (m) return pushCode(i, i + m[0].replace(/[.,]+$/, '').length);
    m = at(RE.iso, s, i);
    if (m && Number(m[3]) <= 12 && Number(m[4]) <= 31 && Number(m[3]) > 0 && Number(m[4]) > 0) {
      pushDate(Number(m[1]), Number(m[3]), Number(m[4]), i, i + m[0].length);
      return i + m[0].length;
    }
    m = at(RE.multiDot, s, i);
    if (m) return pushCode(i, i + m[0].length);
    m = at(RE.email, s, i);
    if (m) return pushCode(i, i + m[0].length, text.slice(i, i + m[0].length));
    m = at(RE.tcx, s, i);
    if (m) {
      push('code', `PANTONE${m[1]}${(m[2] ?? '').toUpperCase()}`, i, i + m[0].length, `Pantone ${m[1]} ${(m[2] ?? '').toUpperCase()}`);
      return i + m[0].length;
    }
    const date = chineseDate(i) || englishDayFirst(i);
    if (date) return date;
    m = at(RE.xl, s, i);
    if (m) return knownCode(i);
    m = at(RE.permille, s, i);
    if (m) {
      const value = mul(parseRat(m[1] ?? '0'), rat(1, 10));
      push('percent', str(value), i, i + m[0].length, `${pretty(value)}%`);
      return i + m[0].length;
    }
    m = at(RE.karat, s, i);
    if (m) return pushCode(i, i + m[0].length, `${m[1]}K`);
    m = at(RE.denier, s, i);
    if (m) {
      push('code', `${m[1]}D`, i, i + m[0].length, `${m[1]}D`);
      return i + m[0].length;
    }
    m = at(RE.enHour, s, i);
    if (m) {
      const suffix = (m[2] ?? '').toLowerCase();
      const h = Number(m[1]);
      if (suffix.startsWith('o')) pushTime(h, 0, false, i, i + m[0].length);
      else pushTime((h % 12) + (suffix.startsWith('p') ? 12 : 0), 0, true, i, i + m[0].length);
      return i + m[0].length;
    }
    m = at(RE.clock, s, i);
    if (m) {
      const h = Number(m[1]);
      const suffix = (m[3] ?? '').toLowerCase();
      pushTime(suffix ? (h % 12) + (suffix.startsWith('p') ? 12 : 0) : h, Number(m[2]), suffix !== '' || h >= 12, i, i + m[0].length);
      return i + m[0].length;
    }
    m = at(RE.aroundClock, s, i);
    if (m) {
      push('number', '24/7', i, i + m[0].length, '24/7', { tier: 'weak' });
      return i + m[0].length;
    }
    m = at(RE.container, s, i);
    if (m) {
      pushMeasure('ft', rat(Number(m[1])), i, i + m[0].length, 'strong', /[A-Z]$/.test(m[0]) ? [] : [`number:${m[1]}`]);
      return i + m[0].length;
    }
    m = zh ? at(RE.dotDate, s, i) : null;
    if (m) {
      const value = str(parseRat(`${m[1]}.${m[2]}`));
      push('date', `${pad(m[1] ?? '')}-${pad(m[2] ?? '')}`, i, i + m[0].length, `${pad(m[1] ?? '')}-${pad(m[2] ?? '')}`, { alts: [`number:${value}`] });
      return i + m[0].length;
    }
    m = at(RE.zhSeason, s, i);
    if (m) {
      const year = (m[1] ?? '').length === 2 ? `20${m[1]}` : (m[1] ?? '');
      push('date', year, i, i + m[0].length, year, { alts: [`number:${year}`] });
      return i + m[0].length;
    }
    m = at(RE.ratio, s, i);
    if (m) {
      const a = Number(m[1]);
      const b = Number(m[2]);
      const alts = a + b === 10 ? [`number:${a * 10}/${b * 10}`] : [];
      push('number', `${a}:${b}`, i, i + m[0].length, `${a}:${b}`, { alts });
      return i + m[0].length;
    }
    if (/^24\/7(?!\d)/.test(s.slice(i, i + 5))) {
      push('number', '24/7', i, i + 4, '24/7', { tier: 'weak' });
      return i + 4;
    }
    const split = slash(i);
    if (split) return split;
    m = at(RE.zhFraction, s, i);
    if (m) return chineseFraction(m, i);
    m = at(RE.enOrdinal, s, i);
    if (m) {
      const n = Number(m[1]);
      const end = i + m[0].length;
      const dayOfMonth = n <= 31 && (/\bthe\s$/i.test(s.slice(Math.max(0, i - 4), i)) || /\b(?:by|before|after|on|until|from|to)\s$/i.test(s.slice(Math.max(0, i - 7), i))) && !/^\s(?!and\b|or\b|to\b|at\b|if\b|is\b|for\b|so\b|please\b|latest\b|of\s(?:this|next|the|each|every)\b)[A-Za-z]/i.test(s.slice(end, end + 12));
      if (dayOfMonth) pushDate(0, 0, n, i, end);
      else push('number', String(n), i, end, String(n), { tier: 'hidden', ordinal: n > 1, alts: [`date:xx-${pad(n)}`] });
      return end;
    }
    const clock = chineseClock(i);
    if (clock) return clock;
    return quantity(i);
  }

  function chineseFraction(m: RegExpExecArray, i: number): number {
    const d = hanValue(m[1] ?? '');
    const n = hanValue(m[2] ?? '');
    const end = i + m[0].length;
    if (!d || !n || d.n === 0n) return end;
    const value = rat(n.n, d.n);
    push('number', str(value), i, end, str(value), { alts: eq(value, HALF) ? ['percent:50'] : [] });
    return end;
  }

  function han(i: number, c: string): number {
    const before = i > 0 ? s.charAt(i - 1) : '';
    for (const idiom of HAN_IDIOMS.get(c) ?? []) {
      if (!s.startsWith(idiom[0], i)) continue;
      const end = i + idiom[0].length;
      if (idiom[0] === '十分' && /^[之钟]/.test(s.slice(end, end + 1))) break;
      if (idiom[0] === '百分百' || idiom[0] === '百分之百') {
        push('percent', '100', i, end, '100%');
        return end;
      }
      for (const value of idiom.slice(1)) {
        if (value === 'W5') push('date', 'W5', i, end, 'Friday', { tier: 'hidden' });
        else if (value === '%100') push('percent', '100', i, end, '100%', { tier: 'hidden' });
        else {
          const [n = '1', d = '1'] = value.split('/');
          const v = rat(Number(n), Number(d));
          push('number', str(v), i, end, str(v), { tier: 'hidden' });
        }
      }
      return end;
    }
    const known = 'YKK欧美英潘加'.includes(c) ? knownCode(i) : 0;
    if (known) return known;

    let m = at(RE.zhWeekday, s, i);
    if (m) {
      const n = WEEKDAY_ZH[m[1] ?? ''] ?? 0;
      push('date', `W${n}`, i, i + m[0].length, m[0]);
      return i + m[0].length;
    }
    m = at(RE.zhOrdinal, s, i);
    if (m) {
      const n = hanInt(m[1]);
      const end = i + m[0].length;
      if (m[2] && n >= 1 && n <= 4) push('code', `Q${n}`, i, end, `Q${n}`);
      else push('number', String(n), i, end, String(n), { tier: 'hidden', ordinal: true, alts: [`date:xx-${pad(n)}`] });
      return end;
    }
    m = at(RE.zhQuarter, s, i);
    if (m) {
      const n = hanInt(m[1]);
      push('code', `Q${n}`, i, i + m[0].length, `Q${n}`);
      return i + m[0].length;
    }
    m = at(RE.zhPercent, s, i);
    if (m) {
      const t = m[1] ?? '';
      const [whole = '', frac] = t.split('点');
      let value = t === '百' ? rat(100) : (hanValue(whole) ?? ONE);
      if (frac) value = parseRat(`${value.n}.${[...frac].map((x) => HAN_DIGIT[x] ?? 0).join('')}`);
      push('percent', str(value), i, i + m[0].length, `${pretty(value)}%`, { alts: eq(value, rat(50)) ? ['number:0.5'] : [] });
      return i + m[0].length;
    }
    m = at(RE.zhPermille, s, i);
    if (m) {
      const value = mul(hanValue(m[1] ?? '') ?? ONE, rat(1, 10));
      push('percent', str(value), i, i + m[0].length, `${pretty(value)}%`);
      return i + m[0].length;
    }
    m = at(RE.zhFraction, s, i);
    if (m) return chineseFraction(m, i);
    m = at(RE.vagueZh, s, i);
    if (m && !(c === '数' && /[总件箱人次尺码个参]/.test(before))) return i + m[0].length;
    m = at(RE.aboutZh, s, i);
    if (m && !(before in HAN_DIGIT)) {
      const value = readChinese(`一${c}`, 0)?.vals[0] ?? ONE;
      const p = i + m[0].length;
      const u = readUnit(p, value, i);
      const num: Num = { vals: [value], end: p, style: 'arabic', weak: true };
      const end = u && u.unit.k !== 'count' ? u.end : p;
      emit(value, i, end, u?.unit ?? null, { nums: [], end, unit: u?.unit ?? null, num, prefixed: false, unitWord: u?.word ?? '' }, false);
      const last = found[found.length - 1];
      if (last && last.figure.start === i) last.tier = 'weak';
      return end;
    }
    m = at(RE.aboveZh, s, i);
    if (m) {
      const value = readChinese(`一${m[1]}`, 0)?.vals[0] ?? ONE;
      push('number', str(value), i + 1, i + m[0].length, `${pretty(value)}+`, { tier: 'weak' });
      return i + m[0].length;
    }
    m = at(RE.thisTwo, s, i);
    // 过两天 is "in a couple of days", but 超过两天 is more than exactly two.
    if (m && !(c === '过' && /[超不经通]/.test(before))) {
      const word = m[1] ?? m[2];
      const unit = word ? (word === '个月' ? 'month' : TIME_ZH[word]) : undefined;
      if (unit) push('measure', `${unit}:2`, i + 1, i + m[0].length, `2 ${unit}s`, { tier: 'hidden' });
      else hide('2', i + 1, i + 2);
      return i + m[0].length;
    }
    if (c === '俩' || c === '仨') {
      hide(c === '俩' ? '2' : '3', i, i + 1);
      return i + 1;
    }
    if (c === '月') {
      m = at(RE.zhNetDays, s, i);
      if (!m) return 0;
      const days = hanValue(m[1] ?? '') ?? ONE;
      pushMeasure('day', days, i, i + m[0].length, 'strong', [`number:${str(days)}`]);
      return i + m[0].length;
    }
    if (c === '每') {
      m = at(RE.gsmPhrase, s, i);
      if (m) {
        const value = hanValue(m[1] ?? '') ?? ONE;
        push('measure', `gsm:${str(value)}`, i, i + m[0].length, `${pretty(value)} gsm`);
        return i + m[0].length;
      }
      const per = perUnit(i);
      if (per) return per;
      m = at(RE.every, s, i);
      const word = m?.[1] ?? '';
      const unit = /小时/.test(word) ? 'hour' : /星期|周/.test(word) ? 'week' : TIME_ZH[word.slice(-1)];
      // 每周五千件: the 周 belongs to 每, not to a weekday.
      if (m && word && unit && !(/周|星期/.test(word) && at(RE.zhWeekday, s, i + m[0].length - word.length))) {
        push('measure', `${unit}:1`, i, i + m[0].length, word, { tier: 'hidden' });
        return i + m[0].length;
      }
      hide('1', i, i + 1);
      return i + 1;
    }
    if (c === '半') return chineseHalf(i);
    m = at(RE.zhHalfSplit, s, i);
    if (m) {
      pushSplit(50, 50, i, i + m[0].length);
      return i + m[0].length;
    }
    if (c === '对' && s.charAt(i + 1) === '折' && !ZH_UNIT_GUARD['折']?.test(s.slice(i + 2, i + 6))) {
      push('percent', '50', i, i + 2, '50% off', { alts: ['zhe:50', 'number:0.5'] });
      return i + 2;
    }
    m = at(RE.zhSplit, s, i);
    if (m) {
      const a = hanInt(m[1]);
      const b = hanInt(m[2]);
      if (a + b === 10) {
        pushSplit(a * 10, b * 10, i, i + 3);
        return i + 3;
      }
    }
    const clock = chineseClock(i);
    if (clock) return clock;
    if (c === '一' && s.charAt(i + 1) === '半') {
      push('number', '0.5', i, i + 2, '1/2', { alts: ['percent:50'] });
      return i + 2;
    }
    m = at(RE.quarterHour, s, i);
    if (m) {
      pushMeasure('minute', rat(m[1] === '一' ? 15 : 45), i, i + m[0].length, 'strong', []);
      return i + m[0].length;
    }
    m = at(RE.liang, s, i);
    if (m) {
      // 二两: 1 两 is 50 g.
      pushMeasure('kg', mul(rat(hanInt(m[1])), rat(1, 20)), i, i + 2, 'strong', []);
      return i + 2;
    }
    if (HAN_START.has(c)) {
      const date = chineseDate(i);
      if (date) return date;
      m = at(RE.ratio, s, i) ?? /^([一二三四五六七八九])比([一二三四五六七八九])(?!较)/.exec(s.slice(i, i + 4));
      if (m) {
        const a = hanInt(m[1]);
        const b = hanInt(m[2]);
        push('number', `${a}:${b}`, i, i + m[0].length, `${a}:${b}`, { alts: a + b === 10 ? [`number:${a * 10}/${b * 10}`] : [] });
        return i + m[0].length;
      }
      const vague = /^([一二三四五六七八九]?十)几/.exec(s.slice(i, i + 4));
      if (vague) {
        // 十几天: more than ten, no exact figure. Lenient, but a concrete number can still pair with it.
        const q = readQuantity(i);
        const n = q?.nums[0];
        if (q && n && q.unit) emit(n.value, i, q.end, q.unit, { ...q, num: { ...q.num, weak: true } }, false);
        const last = found[found.length - 1];
        if (last && last.figure.start === i) {
          last.tier = 'weak';
          // 十几件 is "a dozen or so".
          if (q?.unit?.k === 'count' && last.figure.key === 'number:10') last.alts.push('number:12');
        }
        return i + vague[0].length + (q?.unit && q.unit.k !== 'count' ? Math.max(0, q.end - i - vague[0].length) : 0);
      }
      return quantity(i);
    }
    if (at(RE.prefix, s, i)) {
      const q = quantity(i);
      if (q) return q;
    }
    if (c === '双' && /[色面层向头肩用重边扣排线]/.test(s.charAt(i + 1))) {
      hide('2', i, i + 1);
      return i + 1;
    }
    return 0;
  }

  function chineseHalf(i: number): number {
    const next = s.charAt(i + 1);
    if (next === '价') {
      push('percent', '50', i, i + 2, '50% off', { alts: ['zhe:50', 'number:0.5'] });
      return i + 2;
    }
    const dozen = next === '打' && !/[开样板折版电印包磨]/.test(s.charAt(i + 2));
    if (dozen) {
      push('number', '6', i, i + 2, '6');
      return i + 2;
    }
    if (next === '年' || next === '日') {
      pushMeasure(next === '年' ? 'year' : 'day', HALF, i, i + 2, 'strong', []);
      return i + 2;
    }
    const m = /^半(?:个(?:多)?)?(月|小时|钟头|天|星期|礼拜|公斤|斤|米|寸|英寸|厘米|公分|打)/.exec(s.slice(i, i + 6));
    if (m) {
      const w = m[1] ?? '';
      const unit: Unit | undefined = w === '月' ? { k: 'measure', c: 'month', f: ONE } : ZH_MEASURE.get(w);
      const end = i + m[0].length;
      if (unit?.k === 'measure' && !ZH_UNIT_GUARD[w]?.test(s.slice(end, end + 4))) {
        // Half a month is counted as fifteen days.
        pushMeasure(unit.c, mul(HALF, unit.f), i, end, 'strong', unit.c === 'month' ? ['measure:day:15'] : []);
        return end;
      }
    }
    push('number', '0.5', i, i + 1, '1/2', { tier: next === '个' ? 'weak' : 'hidden', alts: ['percent:50'] });
    return i + 1;
  }

  const lists = listMarkers(s);
  let i = 0;
  while (i < s.length) {
    const c = s.charAt(i);
    let next = 0;
    const marker = lists.get(i);
    if (marker !== undefined) next = marker;
    else if (isLetter(c)) next = letter(i) || i + 1;
    else if (isDigit(c)) next = digit(i);
    else if (c === '.' && isDigit(s.charAt(i + 1)) && !isWordChar(s.charAt(i - 1))) next = quantity(i);
    else if ('$€£¥₩₫₹₽฿½¼¾⅓⅔⅛⅜⅝⅞'.includes(c)) next = quantity(i);
    else if (HAN_START.has(c) || HAN_SPECIAL.has(c)) next = han(i, c);
    else if (/[件款双条顶套种批]/.test(c) && /[寄发给要做拿下有打看出换买个]/.test(s.charAt(i - 1))) hide('1', i, i + 1);
    else if (c === '个' && /[寄发给要做拿下有打出换买]/.test(s.charAt(i - 1))) hide('1', i, i + 1);
    else if (c === '"') quoteOpen = !quoteOpen;
    else if (c === '“') curlyOpen = true;
    else if (c === '”') curlyOpen = false;
    i = next > i ? next : i + 1;
  }
  // "Two (2) cartons" says the number once.
  for (let n = 1; n < found.length; n++) {
    const a = found[n - 1];
    const b = found[n];
    if (a && b && a.tier === 'strong' && a.figure.key === b.figure.key && /^\s?\(\s?$/.test(s.slice(a.figure.end, b.figure.start)) && /^\s?\)/.test(s.slice(b.figure.end, b.figure.end + 2))) b.tier = 'hidden';
  }
  return found;
}

/** "1. ... 2. ..." at line starts: numbering, not quantities. Needs a run that starts at 1. */
function listMarkers(s: string): Map<number, number> {
  const markers = new Map<number, number>();
  const re = /(?:^|\n)[ \t]{0,4}(\d{1,2})[.、)）](?=\s?\S)(?!\d)/g;
  let expected = 1;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    if (Number(m[1]) !== expected) continue;
    const start = m.index + m[0].search(/\d/);
    markers.set(start, m.index + m[0].length);
    expected++;
  }
  return expected > 2 ? markers : new Map<number, number>();
}

/** Every figure a person would recognise as one, in order. */
export function extractFigures(text: string, locale: Locale): Figure[] {
  return scan(text, locale)
    .filter((f) => f.tier !== 'hidden')
    .map((f) => f.figure)
    .sort((a, b) => a.start - b.start || a.end - b.end);
}
