import { createHash, randomBytes, randomInt } from 'node:crypto';

export const secretToken = () => randomBytes(32).toString('base64url');
export const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
/** Human-friendly reference such as Q-7KM4XP2A. Uniqueness is enforced by the database. */
export const reference = (prefix: string) => `${prefix}-${Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')}`;

/** A readable web address. `fallback` stands in for words that cannot be written in one, Chinese above all. */
export function slugify(text: string, fallback: string, code = randomBytes(3).toString('hex')): string {
  const base = text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
  // What is left of a mainly Chinese name is often only a size or a number, as in A4 or 2025, and says nothing.
  const readable = /\p{Script=Han}/u.test(text) ? /[a-z]{3}/.test(base) : base;
  return `${readable ? base : fallback}-${code}`;
}
