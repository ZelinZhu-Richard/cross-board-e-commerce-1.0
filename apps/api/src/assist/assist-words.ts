import { findGlossaryTerms, type Locale } from '@zelo/shared';

const HAN = /[一-鿿]/;
/** Too common to prove anything: every message could contain them. */
const COMMON = new Set('the a an and or with without for from to of in on at by is are be as per each all any no not our your we you it this that colour colours color colors size sizes material materials product products item items made make use used please standard custom customised customized us cm mm inch inches oz gsm kg pcs'.split(' '));
const COMMON_ZH = /厘米|毫米|英寸|公分|[的了和与及或等款类色料质个只件我们你请要用是有在做]/g;
/** Places people write in short. Everything else is covered by the translation or the glossary. */
const SAME_PLACE = [['us', 'usa', 'united states', 'america', '美国'], ['uk', 'united kingdom', 'britain', 'england', '英国'], ['la', 'los angeles', '洛杉矶'], ['ny', 'nyc', 'new york', '纽约'], ['eu', 'europe', '欧洲', '欧盟']];

const plain = (s: string) => s.normalize('NFKC').toLowerCase();
const latin = (s: string) => (plain(s).match(/[a-zà-ɏ]{2,}/g) ?? []).filter((w) => !COMMON.has(w));
/** 帆布手提包 as 帆布, 布手, 手提, 提包: any of them will do. A single character stands for itself, as in 黑色. */
const han = (s: string) => (plain(s).replace(COMMON_ZH, ' ').match(/[一-鿿]+/g) ?? []).flatMap((w) => (w.length === 1 ? [w] : Array.from({ length: w.length - 1 }, (_, i) => w.slice(i, i + 2))));

/** "zippered" and "zipper", "dyed" and "dye": the same word in another form. Short words must be the same. */
function akin(a: string, b: string): boolean {
  if (a === b) return true;
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  if (short.length < 4) return long === `${short}s` || long === `${short}es`;
  return long.startsWith(short.slice(0, Math.max(4, short.length - 2)));
}

/** What a message says, in every language we have it in. */
export class Wording {
  private readonly raw: string;
  private readonly text: string;
  private readonly words: string[];
  constructor(...texts: string[]) {
    this.raw = texts.join('\n').normalize('NFKC');
    this.text = plain(this.raw);
    this.words = [...new Set(latin(this.text))];
  }

  /** How much of `value` this message backs, from 0 to 1. Null when the message has no words in the language of the value. */
  backs(value: string): number | null {
    const names = (group: string[]) => group.some((x) => this.names(x));
    if (findGlossaryTerms(value).some((t) => names([t.en, t.zh, ...(t.enAliases ?? []), ...(t.zhAliases ?? [])]))) return 1;
    const place = SAME_PLACE.find((group) => new Wording(value).holdsAny(group));
    if (place && names(place)) return 1;
    const [en, zh] = [latin(value), han(value)];
    if (place && !en.length && !zh.length) return 0;
    // Only figures and symbols: those are checked elsewhere.
    if (!en.length && !zh.length) return 1;
    const found = en.filter((w) => this.words.some((x) => akin(w, x))).length + zh.filter((w) => this.text.includes(w)).length;
    if (found) return found / (en.length + zh.length);
    return (en.length > 0 && this.words.length > 0) || (zh.length > 0 && HAN.test(this.text)) ? 0 : null;
  }
  private holdsAny(group: string[]) { return group.some((x) => this.names(x)); }
  private names(name: string) {
    const x = plain(name);
    // "ship to the US" is a place, "send us the price" is not.
    if (/^[a-z]{2}$/.test(x)) return new RegExp(`(?<![A-Za-z])${x.toUpperCase()}(?![A-Za-z])`).test(this.raw);
    return HAN.test(x) ? this.text.includes(x) : new RegExp(`(?<![a-z])${x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:s|es)?(?![a-z])`).test(this.text);
  }
}

/** One sentence each, with its mark. A point inside a number ends nothing. */
export const sentences = (text: string) => text.split(/(?<=[。！？!?\n])|(?<=\.)\s+/).map((s) => s.trim()).filter(Boolean);
const clauses = (sentence: string) => sentence.split(/[,，;；]|\s(?:and|but|so)\s|但是?|而且|并且?|所以/);

/** What a reply can commit someone to without a figure, and the words in a request that ask for it. */
const COMMITMENTS: [said: RegExp, asked: RegExp][] = [
  [
    /\b(?:we|i)\b[^.?!]{0,40}\b(?:accept|agree|approve)(?:d|s)?\b|\b(?:it's|that's|it is|you have) a deal\b|^\s*(?:deal|agreed|accepted)\b|\bno problem\b|\b(?:that|this|it|price|deposit|terms?|offer)\b[^.?!]{0,30}\bworks for (?:us|me)\b|\blet's (?:go ahead|proceed|do it)\b|就按[^。？！]{0,12}(?:做|来|办|走|执行)|就这么定|(?:我们?|我方|这边|可以|完全)[^。？！]{0,12}(?:接受|同意|答应|批准)|没问题|成交/i,
    /accept|agree|approve|\bok(?:ay)?\b|\byes\b|\bfine\b|deal|no problem|sounds good|go ahead|works for|proceed|按|接受|同意|答应|批准|没问题|成交|可以|^好|行吧|就这样/i,
  ],
  [/\b(?:we|i) (?:hereby |can |are happy to |am happy to )?confirm\b|\b(?:is|are|hereby|order) confirmed\b|(?:我们?|我方)(?:可以|能)?确认|特此确认|已经?确认/i, /confirm|\bok(?:ay)?\b|\byes\b|agree|accept|确认|同意|接受|可以|没问题/i],
  [/\b(?:promise|guarantee|commit to)\b|保证|承诺|一定(?:会|能)/i, /promise|guarantee|commit|certain|sure|definitely|保证|承诺|一定|肯定/i],
  [/(?<!-|\b(?:feel|you are|you're|are you|i am|i'm|we are|we're)\s)\bfree\b(?!\s(?:to|time)\b)|\b(?:no|without) (?:extra |additional )?(?:charge|cost)\b|\b(?:we|i)(?: will| can|'ll)? (?:cover|bear|absorb)\b|免费|不收费|不另收|包邮|(?:我们?|我方)[^。？！]{0,4}(?:承担|来出)/i, /free|no (?:extra )?(?:charge|cost)|cover|bear|absorb|on us|we (?:will )?pay|免|不收|包邮|承担|我们?出|来出/i],
  [/\brefund|\bcompensat|\bmoney back\b|\bcredit you\b|退款|退钱|退还|赔/i, /refund|compensat|money back|credit|退|赔/i],
  [/\bdiscount|\b(?:lower|reduce|cut) (?:the|our) price|折扣|优惠|打折|降价/i, /discount|lower|reduce|cheap|price|\bcut\b|折|优惠|降|便宜|价/i],
  [
    /\b(?:will|can|'ll|going to|shall)\b[^.?!]*\b(?:today|tonight|tomorrow)\b|(?:今天|今日|今晚|明天|明日|后天)[^。？！]{0,12}(?:发|出|寄|给|交|到|付|安排|完成|做)|(?:发货|出货|寄出|付款|安排)[^。？！]{0,6}(?:今天|明天|后天)/i,
    /today|tonight|tomorrow|\bnow\b|immediately|asap|right away|今|明|后天|马上|立刻|立即|尽快/i,
  ],
  [/\b(?:we|i)\b[^.?!]{0,20}\b(?:place|proceed with) (?:the|an|our|this|your) order|\b(?:we|i) ?(?:will|'ll) (?:pay|transfer|order)\b|(?:我们?|我方)[^。？！]{0,8}(?:下单|付款|打款|汇款)/i, /order|\bpay|transfer|deposit|go ahead|下单|订|付|款|打钱/i],
];
/** Declining, asking or putting something off commits nobody. */
const DECLINES = /\b(?:not|cannot|unable|unless|if|whether|once|consider|discuss|hope|please|let (?:me|us) know|would you|could you)\b|n't\b|不能|不会|无法|暂|没法|还没|未|如果|若|是否|能否|考虑|商量|讨论|希望|请/i;

/** The sentences that commit the writer to something the request does not ask for. */
export function overcommits(text: string, request: string): string[] {
  const open = COMMITMENTS.filter(([, asked]) => !asked.test(request)).map(([said]) => said);
  return sentences(text).filter((s) => !/[?？]["'”’)]*$/.test(s) && clauses(s).some((c) => !DECLINES.test(c) && open.some((said) => said.test(c))));
}

/** The sentences that pass, put together again. */
export const keepSentences = (text: string, locale: Locale, ok: (sentence: string) => boolean) => sentences(text).filter(ok).join(locale === 'zh' ? '' : ' ');
