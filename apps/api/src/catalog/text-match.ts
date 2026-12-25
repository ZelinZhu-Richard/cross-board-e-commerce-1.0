import { Prisma } from '../generated/prisma/client.js';
import { SAME_WORDS } from './search-words.js';

type Sql = Prisma.Sql;
/** One searched word and other ways to write it. `units` is set for longer Chinese words, which may need cutting into pieces. */
export interface Form { whole: string; units: string[] | null }
export type Term = Form[];
/** `audience` is who it is for ("women"). Listings rarely say, so it only decides the order, never what is found. */
export interface Search { terms: Term[]; audience: Term | null }
/** Lower-case text. `near` is what names the product: title, tags, category. `body` is everything. */
export interface Fields { near: Sql; body: Sql }

const MAX_TERMS = 12;
const MAX_UNITS = 24;
const HAN = /\p{Script=Han}/u;

/** Words that say nothing about the product itself. */
const FILLER = /^(a|an|the|for|with|and|or|of|in|on|to|from|by|wholesale|bulk|suppliers?|factory|factories|manufacturers?|批发|采购|工厂|厂家|供应商)$/;
const AUDIENCE: [RegExp, string[]][] = [[/^(men|man|mens|men's|male|gentlemen|男)$/, ['men', '男']], [/^(women|woman|womens|women's|ladies|lady|female|女)$/, ['women', 'ladies', '女']]];

const groups = new Map(SAME_WORDS.flatMap((g) => g.map((w) => [w, g] as const)));
/** Chinese is written without spaces, so words we know are cut out first: 定制帽子 becomes 定制 帽子. Longest first. */
const KNOWN = new RegExp([...groups.keys(), '批发', '采购', '工厂', '厂家', '供应商'].filter((w) => HAN.test(w) && w.length > 1).sort((a, b) => b.length - a.length).join('|'), 'g');

/** Buyers type "backpacks" and suppliers write "backpack". */
const singular = (word: string) => (word.length > 3 ? word.replace(/(?<=sh|ch|ss|x|z)es$|(?<=[^s])s$/, '') : word);

export const cleanQuery = (q: string) => q.normalize('NFKC').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();

const spaced = (q: string) => q.toLowerCase().replace(/’/g, "'").replace(/\bt[\s-]?shirts?\b/g, 't-shirt').replace(/的/g, ' ')
  .replace(/([男女])[士款式生性]|([男女])(?=[包鞋帽衫衬靴凉皮])/g, ' $1$2 ').replace(KNOWN, ' $& ');

/** Only the word as typed is cut: 帆布袋 in pieces fits a canvas travel bag, which is not another word for a tote. */
const form = (word: string, typed: boolean): Form => {
  const units = typed && HAN.test(word) ? (word.match(/\p{Script=Han}|[^\p{Script=Han}]+/gu) ?? []) : [];
  return { whole: word, units: units.length >= 3 && units.length <= MAX_UNITS ? units : null };
};
function term(word: string): Term {
  const one = HAN.test(word) ? word : singular(word);
  return (groups.get(word) ?? groups.get(one) ?? [one]).map((w) => form(w, w === one));
}

export function parseSearch(q: string): Search {
  const text = cleanQuery(q);
  const words = [...new Set(spaced(text).split(/[\s,;|()"“”。、！？，]+/).map((w) => w.replace(/^[.:!?'&/-]+|[.:!?'&/-]+$/g, '')).filter(Boolean))].slice(0, MAX_TERMS);
  // Only punctuation was typed: look for it as it is instead of matching everything.
  if (!words.length) return { terms: text ? [[{ whole: text.toLowerCase(), units: null }]] : [], audience: null };
  const people = AUDIENCE.filter(([pattern]) => words.some((w) => pattern.test(w)));
  const telling = words.filter((w) => !FILLER.test(w) && !AUDIENCE.some(([pattern]) => pattern.test(w)));
  // "women" or "wholesale" alone is still a search.
  return { terms: (telling.length ? telling : words).map(term), audience: people.length ? people.flatMap(([, forms]) => forms.map((w) => form(w, false))) : null };
}

const any = (parts: Sql[]) => Prisma.sql`(${Prisma.join(parts, ' OR ')})`;
const all = (parts: Sql[]) => Prisma.sql`(${Prisma.join(parts, ' AND ')})`;
/** strpos has no wildcards, so % and _ in a search are ordinary characters and need no escaping. */
export const contains = (field: Sql, needle: string): Sql => Prisma.sql`strpos(${field}, lower(${needle}::text)) > 0`;

/** Latin words match from their beginning, so "hat" finds "hats" but not "that". Chinese has no such boundary. */
export function has(field: Sql, needle: string): Sql {
  if (HAN.test(needle) || !/^[a-z0-9]/i.test(needle)) return contains(field, needle);
  return Prisma.sql`${field} ~ ${`(^|[^a-z0-9])${needle.toLowerCase().replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')}`}::text`;
}

/**
 * 帆布托特包 must find 帆布 托特包. The word matches when two-character pieces cover all of it; a single
 * character may fill a gap between pieces, which is how 帆布包 finds 帆布托特包 without also finding 帆布鞋.
 */
function inPieces(field: Sql, units: string[]): Sql {
  const pair = (i: number): Sql | null => (i >= 0 && i < units.length - 1 ? contains(field, units[i]! + units[i + 1]!) : null);
  return all(units.map((unit, i) => {
    const options = [pair(i - 1), pair(i)].filter((x) => x !== null);
    if (unit.length > 1) options.push(contains(field, unit));
    else {
      const left = i === 0 ? Prisma.sql`true` : pair(i - 2);
      const right = i === units.length - 1 ? Prisma.sql`true` : pair(i + 1);
      if (left && right) options.push(all([contains(field, unit), left, right]));
    }
    return any(options);
  }));
}

export function matches({ near, body }: Fields, forms: Term): Sql {
  // 包 alone would also find 包装 and 包边 in descriptions, so one typed character has to be in the name.
  const field = forms.length === 1 && [...forms[0]!.whole].length === 1 && HAN.test(forms[0]!.whole) ? near : body;
  return any(forms.flatMap((f) => [has(field, f.whole), ...(f.units ? [inPieces(field, f.units)] : [])]));
}
export const matchesAll = (fields: Fields, terms: Term[]): Sql => all(terms.map((t) => matches(fields, t)));
