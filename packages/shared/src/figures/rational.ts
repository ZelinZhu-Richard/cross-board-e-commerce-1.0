/** Exact fractions, so that 1.15万 is 11500 and 三分之一 is 1/3 with no float noise. */
export interface Rat {
  n: bigint;
  d: bigint;
}

function gcd(a: bigint, b: bigint): bigint {
  while (b !== 0n) [a, b] = [b, a % b];
  return a < 0n ? -a : a;
}

export function rat(n: bigint | number, d: bigint | number = 1n): Rat {
  const bn = BigInt(n);
  const bd = BigInt(d);
  const g = gcd(bn, bd) || 1n;
  return { n: bn / g, d: bd / g };
}

/** Parses "1,234.50" (separators already checked by the caller). */
export function parseRat(text: string): Rat {
  const [whole = '', frac = ''] = text.replace(/,/g, '').split('.');
  return rat(BigInt((whole || '0') + frac), 10n ** BigInt(frac.length));
}

export const add = (a: Rat, b: Rat): Rat => rat(a.n * b.d + b.n * a.d, a.d * b.d);
export const sub = (a: Rat, b: Rat): Rat => rat(a.n * b.d - b.n * a.d, a.d * b.d);
export const mul = (a: Rat, b: Rat): Rat => rat(a.n * b.n, a.d * b.d);
export const lt = (a: Rat, b: Rat): boolean => a.n * b.d < b.n * a.d;
export const eq = (a: Rat, b: Rat): boolean => a.n === b.n && a.d === b.d;
export const isInt = (a: Rat): boolean => a.d === 1n;
export const HALF = rat(1, 2);
export const ONE = rat(1);
export const ZERO = rat(0);

/** Plain decimal when it terminates, otherwise "n/d". */
export function str(a: Rat): string {
  let d = a.d;
  let places = 0;
  let scale = 1n;
  while (d !== 1n) {
    if (d % 10n === 0n) d /= 10n;
    else if (d % 5n === 0n) d /= 5n;
    else if (d % 2n === 0n) d /= 2n;
    else return `${a.n}/${a.d}`;
    places++;
    scale *= 10n;
  }
  if (places === 0) return a.n.toString();
  const digits = ((a.n * scale) / a.d).toString().padStart(places + 1, '0');
  const cut = digits.length - places;
  return `${digits.slice(0, cut)}.${digits.slice(cut)}`.replace(/\.?0+$/, '');
}

/** With thousands separators, for display. */
export function pretty(a: Rat): string {
  const s = str(a);
  if (s.includes('/')) return s;
  const [whole = '', frac] = s.split('.');
  const grouped = whole.replace(/\B(?=(?:\d{3})+$)/g, ',');
  return frac === undefined ? grouped : `${grouped}.${frac}`;
}
