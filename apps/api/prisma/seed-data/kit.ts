import { createHash } from 'node:crypto';
import { checkFigures, detectLocale, type Locale } from '@zelo/shared';
import type { Prisma } from '../../src/generated/prisma/client.js';
import { PEOPLE } from './companies.js';
import type { Bi, When } from './types.js';

/** Fixed ids are what makes the seed repeatable: a record that exists is recognised and left alone. */
export const id = (kind: string, ...key: (string | number)[]) => ['demo', kind, ...key].join('_');

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
/** Same look as reference() in core/ids.ts, but the same every time for one record. */
export const stableReference = (prefix: string, key: string) =>
  `${prefix}-${[...createHash('sha256').update(`demo|${prefix}|${key}`).digest()].slice(0, 8).map((b) => ALPHABET[b % ALPHABET.length]).join('')}`;

export const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
export const other = (l: Locale): Locale => (l === 'en' ? 'zh' : 'en');

export const person = (key: string) => {
  const p = PEOPLE.find((x) => x.key === key);
  if (!p) throw new Error(`No demo person "${key}"`);
  return { ...p, id: id('user', p.key), orgId: p.org ? id('org', p.org) : '' };
};
export const membersOf = (org: string) => PEOPLE.filter((p) => p.org === org).map((p) => person(p.key));
export const ownerOf = (org: string) => membersOf(org).find((p) => p.role === 'OWNER')!;

/** Everything wrong with the dataset, collected so one run shows all of it. Any entry stops the seed. */
export class Problems {
  readonly list: string[] = [];
  add(where: string, what: string) { this.list.push(`${where}: ${what}`); }
  expect(ok: boolean, where: string, what: string) { if (!ok) this.add(where, what); }

  /** The same rule live translations must pass: every figure has a partner on the other side. */
  translation(where: string, source: string, from: Locale, target: string) {
    this.expect(detectLocale(source) === from, where, `not written in ${from}: ${source}`);
    this.expect(detectLocale(target) === other(from), where, `translation is not in ${other(from)}: ${target}`);
    const check = checkFigures(source, from, target, other(from));
    const list = (f: { raw: string }[]) => f.map((x) => x.raw).join(' | ') || 'none';
    if (!check.ok) this.add(where, `figures differ, missing ${list(check.missing)}, unexpected ${list(check.unexpected)}\n    ${source}\n    ${target}`);
    for (const t of [source, target]) this.expect(!/[—–·→]/.test(t), where, `dash, dot or arrow in copy: ${t}`);
  }
  /** Names and values where one side may have no words ("29 x 38 cm"), so only the figures are compared. */
  pair(where: string, text: Bi) {
    this.expect(!!text.en && !!text.zh, where, 'needs both languages');
    const check = checkFigures(text.en, 'en', text.zh, 'zh');
    this.expect(check.ok, where, `figures differ: ${text.en} / ${text.zh}`);
    this.expect(!/[—–·→]/.test(text.en + text.zh), where, 'dash, dot or arrow in copy');
  }
  stop() { if (this.list.length) throw new Error(`The demo dataset has ${this.list.length} problem(s):\n${this.list.join('\n')}`); }
}

const DAY = 86_400_000;
/** Turns dataset times into dates. Everything is relative to now and must stay in the past. */
export function clock(now: Date) {
  const midnight = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return (when: When): Date => {
    if (typeof when === 'number') return new Date(now.getTime() - when * 60_000);
    const [days, utc] = when;
    const [h, m] = utc.split(':').map(Number) as [number, number];
    return new Date(midnight - days * DAY + (h * 60 + m) * 60_000);
  };
}
export type Clock = ReturnType<typeof clock>;
export const daysFrom = (d: Date, days: number) => new Date(d.getTime() + days * DAY);
