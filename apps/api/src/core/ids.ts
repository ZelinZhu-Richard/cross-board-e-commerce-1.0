import { createHash, randomBytes, randomInt } from 'node:crypto';
import { isIPv6 } from 'node:net';

export const secretToken = () => randomBytes(32).toString('base64url');
export const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');

/** Who limits per address count as one visitor. A home or phone on IPv6 has a whole /64 block to itself, so one address there says nothing. */
export function visitorAddress(ip: string | undefined): string {
  if (!ip) return 'unknown';
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  if (v4 || !isIPv6(ip)) return v4 ?? ip;
  const [head = '', tail] = ip.split('%')[0]!.toLowerCase().split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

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
