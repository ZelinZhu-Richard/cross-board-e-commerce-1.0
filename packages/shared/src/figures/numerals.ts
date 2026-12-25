import { add, HALF, lt, mul, ONE, parseRat, rat, ZERO, type Rat } from './rational.js';
import { EN_COUNTERS, ZH_COUNTERS } from './lexicon.js';

/** A number read at some position, before any unit. */
export interface Num {
  /** One value, or two for 两三天 (2-3 days). */
  vals: Rat[];
  end: number;
  /** For two values: where the second one starts. */
  split?: number;
  style: 'arabic' | 'han' | 'word';
  /** The number before 万 / thousand / k, so that "3-5万" can scale the 3. */
  mantissa?: Rat;
  mult?: Rat;
  /** "one", "a", 一, 两 on their own: only a quantity when a unit or counting word follows. */
  bare?: boolean;
  hidden?: boolean;
  weak?: boolean;
  /** "a" / "an". */
  article?: boolean;
  fraction?: boolean;
  dozen?: boolean;
}

export const HAN_DIGIT: Record<string, number> = {
  零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9,
};
/** 两万半 is 25,000 and 一打半 is 18, but 一打半袖 is a dozen short sleeves and 两万半成品 is 20,000 blanks. */
const HALF_MORE = /半(?![价袖身自码成高拉掌天年月日长圆透球打斤个小周星截条])/y;
const HAN_UNIT: Record<string, number> = { 十: 10, 百: 100, 千: 1000, 万: 10_000, 亿: 100_000_000 };
/** 5千克 is 5 kg, 10万向轮 is not 100,000. */
const UNIT_GUARD: Record<string, RegExp> = {
  百: /[分货搭褶]/, 千: /[克米瓦卡鸟]/, 万: /[向能圣]/, 十: /[字足全]/, 亿: /[^\s\S]/,
};

const isDigit = (c: string | undefined): boolean => c !== undefined && c >= '0' && c <= '9';
export const isHan = (c: string | undefined): boolean => c !== undefined && c >= '\u4e00' && c <= '\u9fff';
const hanDigit = (c: string | undefined): number | undefined => (c === undefined ? undefined : HAN_DIGIT[c]);

function exec(re: RegExp, s: string, i: number): RegExpExecArray | null {
  re.lastIndex = i;
  return re.exec(s);
}

const ARABIC_CHUNK = /\d{1,12}(?:\.\d{1,6})?/y;

/** Reads 一千零五十, 三千五 (3500), 1万5 (15000), 1.5万. `init` is an Arabic number already read. */
function readHan(s: string, start: number, init?: Rat): Num | null {
  let p = start;
  let total = ZERO;
  let section = ZERO;
  let cur: Rat | null = init ?? null;
  let curSingle = false;
  let last = 0;
  let zero = false;
  let chars = 0;
  let mantissa: Rat | undefined;
  for (; p < s.length; p++) {
    const c = s.charAt(p);
    const d = HAN_DIGIT[c];
    if (d !== undefined) {
      if (d === 0) {
        if (cur !== null || last === 0) break;
        zero = true;
        continue;
      }
      if (cur !== null) break;
      // 三百一个: 300 each, not 310.
      if (d === 1 && last >= 100 && !zero && ZH_COUNTERS.has(s.charAt(p + 1))) break;
      cur = rat(d);
      curSingle = true;
      chars++;
      continue;
    }
    if (isDigit(c)) {
      if (last === 0 || cur !== null) break;
      const m = exec(ARABIC_CHUNK, s, p);
      if (!m) break;
      const next = s.charAt(p + m[0].length);
      const value = parseRat(m[0]);
      if (!(next in HAN_UNIT) && !lt(value, rat(last))) break;
      cur = value;
      curSingle = m[0].length === 1 && m[0] !== '0';
      p += m[0].length - 1;
      chars++;
      continue;
    }
    const u = HAN_UNIT[c];
    if (u === undefined || UNIT_GUARD[c]?.test(s.charAt(p + 1))) break;
    if (u < 10_000) {
      if (last !== 0 && last < 10_000 && u >= last) break;
      if (cur === null) {
        if (u !== 10 || (last !== 0 && !zero && last < 100)) break;
        cur = ONE;
      }
      mantissa ??= cur;
      section = add(section, mul(cur, rat(u)));
    } else {
      const before: Rat = cur === null ? section : add(section, cur);
      if (before.n === 0n && (u === 10_000 || total.n === 0n)) break;
      mantissa ??= before;
      if (u === 10_000) total = add(total, mul(before, rat(u)));
      else total = mul(add(total, before), rat(u));
      section = ZERO;
    }
    cur = null;
    curSingle = false;
    zero = false;
    last = u;
    chars++;
  }
  if (chars === 0) return null;
  let value = add(total, section);
  let simple = mantissa !== undefined && cur === null;
  if (cur === null && last >= 1000 && exec(HALF_MORE, s, p)) {
    value = add(value, rat(last, 2));
    simple = false;
    p++;
  }
  if (cur !== null) {
    value = add(value, last >= 100 && !zero && curSingle ? mul(cur, rat(last, 10)) : cur);
    simple = false;
  }
  const num: Num = { vals: [value], end: p, style: init ? 'arabic' : 'han' };
  if (simple && mantissa && last >= 100) {
    num.mantissa = mantissa;
    num.mult = rat(value.n * mantissa.d, value.d * mantissa.n);
  }
  if (last === 0) num.bare = true;
  return num;
}

const HAN_NUMERAL = /[零〇一二两三四五六七八九十百千万亿]/;
const HAN_DECIMAL = /([一二两三四五六七八九十零]{1,3})点([零〇一二三四五六七八九]{1,4})(?![十点])/y;

export function readChinese(s: string, i: number): Num | null {
  const num = readHanNumber(s, i);
  if (!num || num.hidden) return num;
  const dozen = exec(ZH_DOZEN, s, num.end);
  if (!dozen) return num;
  const end = num.end + dozen[0].length;
  return { ...num, ...dozens(num.vals, s, end), bare: false, mantissa: num.vals[0], mult: TWELVE, dozen: true };
}

const TWELVE = rat(12);
/** `n` dozen, and half a dozen more when 半 follows. */
function dozens(n: Rat[], s: string, end: number): { vals: Rat[]; end: number } {
  const half = exec(HALF_MORE, s, end) ? HALF : ZERO;
  return { vals: n.map((v, at) => mul(at === n.length - 1 ? add(v, half) : v, TWELVE)), end: end + (half === HALF ? 1 : 0) };
}

function readHanNumber(s: string, i: number): Num | null {
  const c = s.charAt(i);
  if (!HAN_NUMERAL.test(c) || c === '〇') return null;

  const dec = exec(HAN_DECIMAL, s, i);
  if (dec) {
    const whole = dec[1] === '零' ? ZERO : readHan(dec[1] ?? '', 0)?.vals[0];
    const digits = [...(dec[2] ?? '')].map((x) => HAN_DIGIT[x] ?? 0).join('');
    const end = i + dec[0].length;
    const next = s.charAt(end);
    // 有两点一定要确认 is "two points", not 2.1.
    const idiom = digits.endsWith('1') && isHan(next) && /[定般起个下些样直旦致共边会切]/.test(next);
    if (whole && !idiom) {
      const value = parseRat(`${whole.n}.${digits}`);
      if (next in HAN_UNIT) {
        const scaled = readHan(s, end, value);
        if (scaled) return { ...scaled, style: 'han' };
      }
      return { vals: [value], end, style: 'han' };
    }
  }

  let run = i;
  while (hanDigit(s[run]) !== undefined) run++;
  const length = run - i;
  // 二零二七, 一三八〇...: digits read one by one.
  if (length >= 3 && !(s.charAt(run) in HAN_UNIT)) {
    const text = [...s.slice(i, run)].map((x) => HAN_DIGIT[x] ?? 0).join('');
    const strong = length >= 4 || /[零〇]/.test(s.slice(i, run));
    return { vals: [parseRat(text)], end: run, style: 'han', hidden: !strong };
  }

  const pair = findPair(s, i);
  if (pair !== null) {
    const window = s.slice(i, i + 24);
    const at = pair - i;
    const a = readHan(window.slice(0, at + 1) + window.slice(at + 2), 0);
    const b = readHan(window.slice(0, at) + window.slice(at + 1), 0);
    const va = a?.vals[0];
    const vb = b?.vals[0];
    if (a && b && va && vb && a.end === b.end) {
      return { vals: [va, vb], end: i + a.end + 1, split: pair + 1, style: 'han', bare: a.bare };
    }
  }

  if (length === 2 && !(s.charAt(run) in HAN_UNIT)) {
    const text = [...s.slice(i, run)].map((x) => HAN_DIGIT[x] ?? 0).join('');
    if (/[折成]/.test(s.charAt(run))) {
      return { vals: [parseRat(text)], end: run, style: 'han' };
    }
    if (!(s.charAt(i + 1) === '一' && ZH_COUNTERS.has(s.charAt(run)))) {
      return { vals: [parseRat(text)], end: run, style: 'han', hidden: true };
    }
  }
  return readHan(s, i);
}

/** Position of the first digit of an approximate pair inside the numeral at i: 两三天, 十七八个, 三四百. */
function findPair(s: string, i: number): number | null {
  for (let p = i; p < i + 12; p++) {
    const c = s.charAt(p);
    if (c === '' || !HAN_NUMERAL.test(c)) return null;
    const a = HAN_DIGIT[c];
    const b = hanDigit(s[p + 1]);
    if (a === undefined || b === undefined || a === 0 || b === 0) continue;
    if (hanDigit(s[p + 2]) !== undefined) return null;
    return b === a + 1 || (a === 3 && b === 5) ? p : null;
  }
  return null;
}

const ARABIC = /(?:\d{1,3}(?:,\d{3})+(?!\d)|\d+)(?:\.\d+)?|\.\d+/y;
const MIXED_FRACTION = /(\d{1,4})(?:\s|-)(\d{1,2})\/(2|3|4|8|16|32)(?![\d/])/y;
const FRACTION = /([1-9]\d?)\/(2|3|4|8|16|32)(?![\d/%])/y;
const VULGAR: Record<string, [number, number]> = {
  '½': [1, 2], '¼': [1, 4], '¾': [3, 4], '⅓': [1, 3], '⅔': [2, 3], '⅛': [1, 8], '⅜': [3, 8], '⅝': [5, 8], '⅞': [7, 8],
};
const EN_MULT = /(?:\s?-?\s?)(hundred|thousand|million|billion|mil|mn|bn|k|dozens?|doz|dz)(?![A-Za-z0-9])/iy;
const MULT: Record<string, Rat> = {
  hundred: rat(100), thousand: rat(1000), k: rat(1000), w: rat(10_000), million: rat(1_000_000), mil: rat(1_000_000),
  mn: rat(1_000_000), billion: rat(1_000_000_000), bn: rat(1_000_000_000), dozen: rat(12), dozens: rat(12), doz: rat(12), dz: rat(12),
};
const ZH_W = /\s?w(?![A-Za-z0-9])/iy;
const ZH_BIG = /\s?(?=[十百千万亿])/y;
const ZH_DOZEN = /\s?打(?![开样板折版电印包磨])/y;

export function readArabic(s: string, i: number, zh: boolean): Num | null {
  const vulgar = VULGAR[s.charAt(i)];
  if (vulgar) return { vals: [rat(...vulgar)], end: i + 1, style: 'arabic', fraction: true };
  const mixed = exec(MIXED_FRACTION, s, i);
  if (mixed && Number(mixed[2]) < Number(mixed[3])) {
    const value = add(parseRat(mixed[1] ?? '0'), rat(Number(mixed[2]), Number(mixed[3])));
    return { vals: [value], end: i + mixed[0].length, style: 'arabic', fraction: true };
  }
  const frac = exec(FRACTION, s, i);
  if (frac && Number(frac[1]) < Number(frac[2])) {
    return { vals: [rat(Number(frac[1]), Number(frac[2]))], end: i + frac[0].length, style: 'arabic', fraction: true };
  }
  const m = exec(ARABIC, s, i);
  if (!m || m[0].length > 60) return null;
  let value = parseRat(m[0]);
  let end = i + m[0].length;
  const after = VULGAR[s.charAt(end)] ?? (s.charAt(end) === ' ' ? VULGAR[s.charAt(end + 1)] : undefined);
  if (after) {
    return { vals: [add(value, rat(...after))], end: end + (VULGAR[s.charAt(end)] ? 1 : 2), style: 'arabic', fraction: true };
  }
  const andHalf = exec(AND_A_HALF, s, end);
  if (andHalf) return times(add(value, HALF), s, end + andHalf[0].length, 'arabic');

  const big = exec(ZH_BIG, s, end);
  if (big) {
    const han = readHan(s, end + big[0].length, value);
    if (han) return han;
  }
  const mult = exec(EN_MULT, s, end) ?? (zh ? exec(ZH_W, s, end) : null);
  if (mult) {
    const word = (mult[1] ?? 'w').toLowerCase();
    const factor = MULT[word] ?? ONE;
    const mantissa = value;
    value = mul(value, factor);
    end += mult[0].length;
    const more = exec(AND_A_HALF, s, end);
    if (more) return { vals: [add(value, mul(factor, HALF))], end: end + more[0].length, style: 'arabic' };
    return { vals: [value], end, style: 'arabic', mantissa, mult: factor, dozen: word.startsWith('d') };
  }
  const dozen = exec(ZH_DOZEN, s, end);
  if (dozen) {
    return { ...dozens([value], s, end + dozen[0].length), style: 'arabic', mantissa: value, mult: TWELVE, dozen: true };
  }
  return { vals: [value], end, style: 'arabic' };
}

/** "one and a half", "a dozen and a half". */
const AND_A_HALF = /\s+and\s+a\s+half(?![A-Za-z])/iy;

/** "one and a half dozen": the number read so far, times the word that follows, if one does. */
function times(value: Rat, s: string, end: number, style: Num['style']): Num {
  const m = exec(EN_MULT, s, end);
  if (!m) return { vals: [value], end, style };
  const factor = MULT[(m[1] ?? '').toLowerCase()] ?? ONE;
  return { vals: [mul(value, factor)], end: end + m[0].length, style, mantissa: value, mult: factor };
}

const SMALL: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const WORD = /[A-Za-z]+/y;
const GAP_WORD = /(?:\s{1,2}|-)([A-Za-z]+)/y;
const DENOM: Record<string, number> = { half: 2, halves: 2, third: 3, thirds: 3, quarter: 4, quarters: 4, fourth: 4, fourths: 4, fifth: 5, fifths: 5, tenth: 10, tenths: 10 };

const isNumberWord = (w: string): boolean => w in SMALL || w in TENS;

/** Reads "two hundred and fifty", "twenty-five", "one and a half", "a dozen", "half a million". */
export function readEnglish(s: string, i: number): Num | null {
  const first = exec(WORD, s, i)?.[0].toLowerCase();
  if (!first) return null;
  const firstEnd = i + first.length;

  if (first === 'half') {
    const m = exec(/half(?:\s|-)(?:an?\s)?(dozen|hundred|thousand|million|billion)(?![A-Za-z])/iy, s, i);
    if (m) return { vals: [mul(HALF, MULT[(m[1] ?? '').toLowerCase()] ?? ONE)], end: i + m[0].length, style: 'word' };
    return null;
  }
  if (first === 'a' || first === 'an') {
    const vague = exec(/an?\s(?:couple\sof\s|few\s|couple\s)?/iy, s, i)?.[0] ?? '';
    const many = /couple/i.test(vague) ? exec(/(hundred|thousand|dozen|million)(?![A-Za-z])/iy, s, i + vague.length) : null;
    if (many) {
      return { vals: [mul(rat(2), MULT[(many[1] ?? '').toLowerCase()] ?? ONE)], end: i + vague.length + many[0].length, style: 'word', weak: true };
    }
    if (/couple/i.test(vague)) return { vals: [rat(2)], end: i + vague.trimEnd().length, style: 'word', hidden: true };
    if (/few/i.test(vague)) return null;
    const next = exec(GAP_WORD, s, firstEnd);
    const w = next?.[1]?.toLowerCase() ?? '';
    if (next && w in DENOM && w !== 'half' && !w.endsWith('s')) {
      const end = firstEnd + next[0].length;
      const of = /^\s+of\b/i.test(s.slice(end, end + 6));
      return { vals: [rat(1, DENOM[w] ?? 1)], end, style: 'word', hidden: !of, fraction: true };
    }
    if (!(next && w in MULT && w.length > 3)) return { vals: [ONE], end: firstEnd, style: 'word', bare: true, article: true };
  } else if (!isNumberWord(first)) {
    return null;
  }

  let total = 0;
  let section = 0;
  let small = 0;
  let end = i;
  let p = i;
  let word = first;
  let wordEnd = firstEnd;
  let words = 0;
  let lastKind = '';
  let mantissa: number | undefined;
  let lastMult = 0;
  let dozen = false;
  for (;;) {
    let kind = '';
    if (word === 'a' || word === 'an') {
      if (words > 0) break;
      kind = 'small';
      small = 1;
    } else if (word in SMALL) {
      const v = SMALL[word] ?? 0;
      if (lastKind === 'small' || (lastKind === 'tens' && (v === 0 || v > 9))) break;
      small += v;
      kind = 'small';
    } else if (word in TENS) {
      if (lastKind === 'small' || lastKind === 'tens') break;
      small += TENS[word] ?? 0;
      kind = 'tens';
    } else if (word === 'hundred') {
      if (small === 0) break;
      mantissa = small;
      section += small * 100;
      small = 0;
      lastMult = 100;
      kind = 'mult';
    } else if (word === 'thousand' || word === 'million' || word === 'billion') {
      const factor = word === 'thousand' ? 1e3 : word === 'million' ? 1e6 : 1e9;
      if (section + small === 0) break;
      mantissa = section + small;
      total += (section + small) * factor;
      section = 0;
      small = 0;
      lastMult = factor;
      kind = 'mult';
    } else if (word === 'dozen' && words > 0) {
      if (section + small === 0) break;
      mantissa = section + small;
      total += (section + small) * 12;
      section = 0;
      small = 0;
      lastMult = 12;
      dozen = true;
      kind = 'mult';
    } else break;
    words++;
    lastKind = kind;
    end = wordEnd;
    if (dozen) break;
    p = end;
    let next = exec(GAP_WORD, s, p);
    if (next?.[1]?.toLowerCase() === 'and' && lastKind === 'mult') {
      const after = exec(GAP_WORD, s, p + next[0].length);
      if (!after || !isNumberWord((after[1] ?? '').toLowerCase())) break;
      p += next[0].length;
      next = after;
    }
    if (!next) break;
    word = (next[1] ?? '').toLowerCase();
    wordEnd = p + next[0].length;
  }
  if (words === 0) return null;
  let value = rat(total + section + small);
  const isOne = value.n === 1n && value.d === 1n;

  const tail = s.slice(end, end + 60);
  const point = /^\s+point((?:\s+(?:zero|one|two|three|four|five|six|seven|eight|nine)){1,4})(?![A-Za-z])/i.exec(tail);
  if (point && lastMult === 0) {
    const digits = (point[1] ?? '').trim().toLowerCase().split(/\s+/).map((w) => SMALL[w] ?? 0).join('');
    value = parseRat(`${value.n}.${digits}`);
    end += point[0].length;
    return times(value, s, end, 'word');
  }
  const half = exec(AND_A_HALF, s, end);
  if (half) {
    if (lastMult === 0) return times(add(value, HALF), s, end + half[0].length, 'word');
    return { vals: [add(value, rat(lastMult, 2))], end: end + half[0].length, style: 'word' };
  }
  const denom = /^[\s-]([A-Za-z]+)/.exec(tail);
  const dw = denom?.[1]?.toLowerCase() ?? '';
  if (denom && lastMult === 0 && dw in DENOM && small < (DENOM[dw] ?? 0) && (isOne ? !dw.endsWith('s') : dw.endsWith('s') || dw === 'quarter')) {
    return { vals: [rat(small, DENOM[dw] ?? 1)], end: end + denom[0].length, style: 'word', fraction: true };
  }
  const num: Num = { vals: [value], end, style: 'word', dozen };
  if (value.n === 0n) num.hidden = true;
  if (isOne) num.bare = true;
  if (lastKind === 'mult' && mantissa !== undefined) {
    num.mantissa = rat(mantissa);
    num.mult = rat(value.n, mantissa);
  }
  return num;
}

const NEXT_COUNTER = /(?:\s{0,2}|-)([A-Za-z]+)/y;
/** Is the thing at `end` a counting word, in either language? */
export function counterAt(s: string, end: number): boolean {
  let p = end;
  if (s.charAt(p) === ' ') p++;
  if (/[多来余]/.test(s.charAt(p))) p++;
  if (ZH_COUNTERS.has(s.charAt(p))) return true;
  const word = exec(NEXT_COUNTER, s, end)?.[1]?.toLowerCase();
  return word !== undefined && EN_COUNTERS.has(word);
}
