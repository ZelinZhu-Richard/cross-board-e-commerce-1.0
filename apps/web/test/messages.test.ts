import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const load = (l: string, f: string) => JSON.parse(readFileSync(new URL(`../messages/${l}/${f}`, import.meta.url), 'utf8')) as object;
const flat = (o: object, p = ''): [string, string][] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'object' ? flat(v as object, `${p}${k}.`) : [[p + k, String(v)] as [string, string]]));
const names = (s: string) => [...s.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]!).filter((x) => x !== 'one').sort();

for (const f of readdirSync(new URL('../messages/en', import.meta.url))) {
  it(`${f} says the same things in both languages`, () => {
    const [en, zh] = [new Map(flat(load('en', f))), new Map(flat(load('zh', f)))];
    expect([...zh.keys()].sort()).toEqual([...en.keys()].sort());
    for (const [k, v] of en) expect([...new Set(names(zh.get(k)!))], k).toEqual([...new Set(names(v))]);
  });
  it(`${f} keeps to the house style`, () => {
    for (const l of ['en', 'zh']) for (const [k, v] of flat(load(l, f))) expect(v, `${l} ${k}`).not.toMatch(/—|→|·|^\s|\s$/);
  });
}
