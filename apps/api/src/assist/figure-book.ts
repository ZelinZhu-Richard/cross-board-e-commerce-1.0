import { extractFigures, INCOTERMS, type Currency, type Figure, type Locale } from '@zelo/shared';

/** Where a figure was said. seq is null for a figure from a saved record rather than a message. */
export interface Said { seq: number | null; at: Date }
type Incoterm = (typeof INCOTERMS)[number];

const iso = (d: Date) => d.toISOString().slice(0, 10);
const numbersIn = (key: string) => key.match(/\d+(?:\.\d+)?/g) ?? [];

const TERMS: Record<Incoterm, RegExp> = {
  EXW: /(?<![a-z])(?:exw(?![a-z])|ex[- ]?works?(?![a-z]))|工厂交货|出厂价/i, FOB: /(?<![a-z])(?:fob(?![a-z])|free on board)|离岸价|船上交货/i, CIF: /(?<![a-z])(?:cif(?![a-z])|cost,? insurance,? and freight)|到岸价/i,
  DAP: /(?<![a-z])(?:dap(?![a-z])|delivered at place)|目的地交货/i, DDP: /(?<![a-z])(?:ddp(?![a-z])|delivered,? duty paid)|完税后?交货/i,
};
/** Words that can follow a price or a number of days. Any other word after a number is what it counts: "200 totes". */
const NOT_COUNTED = new Set('x by each ea per a an is are was would will can could should please pls ok okay for from if in on at to then and or but with now instead max maximum min minimum fob exw cif dap ddp ex only plus today this that we you it the as not incl including final all delivered landed'.split(' '));
const COUNTED_BEFORE = /(?:qty|quantity|moq|数量|起订量?)[\s:：]*(?:is|of|是|为)?\s*$/i;
const COUNTED_AFTER = /^\s*[个件双条只顶套款种箱包袋盒批张片把对]/;
/** "Two open points", 两个问题: the writer's own counting, not a figure of the deal. */
const OWN_COUNT = /^\s*(?:(?:open|main|key|other|unclear)\s+)?(?:sides|parties|points|questions|topics|issues|things|matters)\b|^\s*(?:方|点|项|个问题|个方面|个要点|件事)/i;
/** A percentage of something else than the price. */
const NOT_PAYMENT = /cotton|poly|nylon|wool|leather|linen|viscose|spandex|elastane|recycled|organic|\boff\b|discount|tolerance|defect|overrun|棉|涤|尼龙|羊毛|皮|麻|再生|有机|折扣|优惠|误差|不良|溢短/i;
const PAYMENT = /deposit|balance|payment|\bpa(?:y|id)\b|t\/t|l\/c|advance|up ?front|定金|订金|首付|尾款|余款|预付|货款|付款/i;

function counts(text: string, f: Figure): boolean {
  if (f.key.includes('.')) return false;
  if (COUNTED_BEFORE.test(text.slice(Math.max(0, f.start - 20), f.start))) return true;
  const after = text.slice(f.end, f.end + 24);
  const word = /^[\s-]*([a-z]+)/i.exec(after)?.[1];
  return word ? !NOT_COUNTED.has(word.toLowerCase()) : COUNTED_AFTER.test(after);
}
/** Is this percentage or split in a clause about paying? "100% cotton" is not. */
function isPayment(text: string, f: Figure): boolean {
  const before = text.slice(0, f.start).split(/[,;，；。\n]/).at(-1)!;
  const clause = before + f.raw + text.slice(f.end).split(/[,;，；。\n]/)[0]!;
  return PAYMENT.test(clause) || !NOT_PAYMENT.test(clause);
}

/**
 * Every figure people really wrote, by its language-independent key. A model's answer is only
 * believed where its numbers can be found in here, whatever the model says about its sources, and
 * only for the kind of thing the number was said about: 1,500 pieces do not make $1,500 known.
 */
export class FigureBook {
  /** Figure keys, plus "bare:n" (a number that counts nothing), "payment:n" (a percentage to pay) and "term:FOB". */
  private readonly keys = new Map<string, Said[]>();
  private readonly plain = new Set<string>();
  private readonly byUnit = new Map<string, Set<string>>();
  private readonly currencies = new Set<string>();
  private readonly monthDays = new Set<string>();

  add(text: string, locale: Locale | null, said: Said, skipMoney = false) {
    // Text without words ("1,500 / 3,000") has no language, so it is read both ways.
    for (const l of locale ? [locale] : (['en', 'zh'] as const)) {
      for (const f of extractFigures(text, l)) {
        if (skipMoney && f.kind === 'money') continue;
        this.addKey(f.key, said);
        if (f.kind === 'number' && !counts(text, f)) this.put(`bare:${f.key.slice(7)}`, said);
        // "30/70" and 三七开 state two percentages.
        const split = /^number:(\d+)\/(\d+)$/.exec(f.key)?.slice(1) ?? [];
        for (const p of split) this.put(`percent:${p}`, said);
        if ((f.kind === 'percent' || split.length) && isPayment(text, f)) for (const p of split.length ? split : numbersIn(f.key)) this.put(`payment:${p}`, said);
      }
    }
    for (const term of INCOTERMS) if (TERMS[term].test(text)) this.put(`term:${term}`, said);
  }
  /** A figure from a saved record, whose meaning is known. */
  addKey(key: string, said: Said) {
    this.put(key, said);
    const [kind, second = '', third = ''] = key.split(':');
    if (kind === 'money') this.currencies.add(second);
    if (kind === 'measure') this.byUnit.set(second, new Set([...(this.byUnit.get(second) ?? []), ...numbersIn(third)]));
    if (kind === 'date') this.monthDays.add(second.slice(-5));
    if (kind === 'number' || kind === 'measure' || kind === 'money' || kind === 'percent') for (const n of numbersIn(key.split(':').at(-1)!)) this.plain.add(n);
  }
  private put(key: string, said: Said) { this.keys.set(key, [...(this.keys.get(key) ?? []), said]); }

  private at(key: string) { return this.keys.get(key) ?? []; }
  knows(currency: Currency) { return this.currencies.has(currency); }
  term(term: Incoterm) { return this.at(`term:${term}`).length > 0; }
  count(n: number) { return this.at(`number:${n}`); }
  payment(n: number) { return this.at(`payment:${n}`); }
  days(n: number) { return [...this.at(`measure:day:${n}`), ...(n % 7 === 0 ? this.at(`measure:week:${n / 7}`) : []), ...this.at(`bare:${n}`)]; }
  /** "Can you do 4.2?" counts as money only in a currency the two sides have been using. */
  money(amount: number, currency: Currency) { return [...this.at(`money:${currency}:${amount}`), ...(this.knows(currency) ? this.at(`bare:${amount}`) : [])]; }
  /** A date written without a year means the next one after the message. */
  date(day: string) {
    return [...this.at(`date:${day}`), ...this.at(`date:${day.slice(5)}`).filter(({ at }) => {
      const thisYear = `${at.getUTCFullYear()}-${day.slice(5)}`;
      return day === (thisYear >= iso(at) ? thisYear : `${at.getUTCFullYear() + 1}-${day.slice(5)}`);
    })];
  }

  /** True when a sentence contains a figure nobody wrote. "One" is let through: it is as often an article as a count. */
  hasUnknown(text: string, locale: Locale): boolean {
    return extractFigures(text, locale).some((f) => {
      const { key, kind } = f;
      if (this.keys.has(key) || key === 'number:1') return false;
      const [, second = '', third = ''] = key.split(':');
      if (kind === 'number') {
        if (Number(second) <= 10 && OWN_COUNT.test(text.slice(f.end, f.end + 30))) return false;
        return counts(text, f) || !numbersIn(second).every((n) => this.plain.has(n));
      }
      // "42 x 30 x 12 cm" is read in one piece or in three depending on how it was typed.
      if (kind === 'measure') { const known = this.byUnit.get(second); return !known || !numbersIn(third).every((n) => known.has(n) || this.keys.has(`bare:${n}`)); }
      if (kind === 'money') return !this.money(Number(third), second as Currency).length;
      if (kind === 'date') return /^\d{4}-\d\d-\d\d$/.test(second) ? !this.date(second).length : !this.monthDays.has(second);
      return true;
    });
  }
}
