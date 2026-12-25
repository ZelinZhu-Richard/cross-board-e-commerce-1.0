import type { Locale } from '../locale.js';
import { normalize } from './normalize.js';
import { changedTerms, flipped, noteUnits, sameUnit, swapped, withUnit } from './relations.js';
import { scan } from './scan.js';
import type { Figure, FigureCheck, Scanned, Tier } from './types.js';

const keysOf = (f: Scanned): string[] => [f.figure.key, ...f.alts];

/**
 * Compares the figures of a message with those of its translation. Every strong figure needs a
 * partner of its own on the other side, so a number that appears twice must appear twice. The
 * partners must also belong to the same things (see relations.ts).
 */
export function checkFigures(sourceText: string, sourceLocale: Locale, targetText: string, targetLocale: Locale): FigureCheck {
  const source = scan(sourceText, sourceLocale);
  const target = scan(targetText, targetLocale);
  const sourceNorm = normalize(sourceText);
  const targetNorm = normalize(targetText);
  noteUnits(sourceNorm, source);
  noteUnits(targetNorm, target);

  const usedSource = new Set<Scanned>();
  const usedTarget = new Set<Scanned>();
  const pairs: { source: Figure; target: Figure }[] = [];
  const links: [Scanned, Scanned][] = [];

  const link = (a: Scanned, b: Scanned): void => {
    usedSource.add(a);
    usedTarget.add(b);
    links.push([a, b]);
    if (a.tier !== 'hidden' || b.tier !== 'hidden') pairs.push({ source: a.figure, target: b.figure });
  };

  const take = (list: Scanned[] | undefined): Scanned | undefined => {
    while (list?.length && usedTarget.has(list[list.length - 1] as Scanned)) list.pop();
    return list?.pop();
  };
  const takeOther = (units: Map<string | undefined, Scanned[]>, a: Scanned): Scanned | undefined => {
    for (const list of units.values()) {
      const b = list[0] && sameUnit(a, list[0]) ? take(list) : undefined;
      if (b) return b;
    }
    return undefined;
  };

  const pass = (sourceTiers: Tier[], targetTiers: Tier[], loose: boolean): void => {
    // By key, then by what is counted: 500双 pairs with "500 pairs" before a bare 500, never with "500 pcs".
    const index = new Map<string, Map<string | undefined, Scanned[]>>();
    for (const t of target) {
      if (usedTarget.has(t) || !targetTiers.includes(t.tier)) continue;
      for (const key of loose ? keysOf(t) : [t.figure.key]) {
        let units = index.get(key);
        if (!units) index.set(key, (units = new Map()));
        const list = units.get(t.counts);
        if (list) list.push(t);
        else units.set(t.counts, [t]);
      }
    }
    // Lists are consumed from the end, so put the first occurrence last.
    for (const units of index.values()) for (const list of units.values()) list.reverse();
    for (const a of source) {
      if (usedSource.has(a) || !sourceTiers.includes(a.tier)) continue;
      for (const key of loose ? keysOf(a) : [a.figure.key]) {
        const units = index.get(key);
        const b = units && (take(units.get(a.counts)) ?? takeOther(units, a));
        if (b) {
          link(a, b);
          break;
        }
      }
    }
  };

  const soft: Tier[] = ['weak', 'hidden'];
  pass(['strong'], ['strong'], false);
  pass(['strong'], ['strong'], true);
  splitParts(source, target, usedSource, usedTarget, (whole, part) => pairs.push({ source: whole, target: part }));
  splitParts(target, source, usedTarget, usedSource, (whole, part) => pairs.push({ source: part, target: whole }));
  pass(['strong'], ['weak'], true);
  pass(['weak'], ['strong'], true);
  pass(['strong'], ['hidden'], true);
  pass(['hidden'], ['strong'], true);
  pass(soft, soft, false);
  elided(source, target, usedSource, usedTarget, targetNorm, link);
  elided(target, source, usedTarget, usedSource, sourceNorm, (b, a) => link(a, b));

  const missing = source.filter((f) => f.tier === 'strong' && !usedSource.has(f));
  const unexpected = target.filter((f) => f.tier === 'strong' && !usedTarget.has(f));
  for (const [a, b] of swapped(sourceNorm, targetNorm, links)) {
    missing.push(a);
    unexpected.push(b);
    const n = pairs.findIndex((p) => p.source === a.figure && p.target === b.figure);
    if (n >= 0) pairs.splice(n, 1);
  }
  // "third batch" against 第二批: neither is a quantity, but they cannot both be right.
  const ordinalsA = source.filter((f) => f.ordinal && !usedSource.has(f));
  const ordinalsB = target.filter((f) => f.ordinal && !usedTarget.has(f));
  if (ordinalsA.length > 0 && ordinalsB.length > 0) {
    missing.push(...ordinalsA);
    unexpected.push(...ordinalsB);
  }

  const terms = changedTerms(sourceText, targetText);
  const said = new Set([...missing, ...unexpected].map((f) => f.figure));
  const turned = flipped(sourceNorm, targetNorm, links.filter(([a, b]) => !said.has(a.figure) && !said.has(b.figure)));
  for (const f of turned.missing) {
    const n = pairs.findIndex((p) => p.source.start === f.start && p.source.end === f.end);
    if (n >= 0) pairs.splice(n, 1);
  }
  const inOrder = (list: Scanned[], others: Scanned[], more: Figure[]): Figure[] => {
    const same = new Set(others.map((f) => f.figure.key));
    const figures = list.map((f) => (same.has(f.figure.key) ? withUnit(f) : f.figure));
    // The scan may have seen the same words already ("per dozen").
    for (const f of more) if (!figures.some((g) => g.start < f.end && f.start < g.end)) figures.push(f);
    return figures.sort((a, b) => a.start - b.start);
  };
  const lost = inOrder(missing, unexpected, [...turned.missing, ...terms.missing]);
  const gained = inOrder(unexpected, missing, [...turned.unexpected, ...terms.unexpected]);
  return {
    ok: lost.length === 0 && gained.length === 0,
    pairs: pairs.sort((a, b) => a.source.start - b.source.start || a.target.start - b.target.start),
    missing: lost,
    unexpected: gained,
  };
}

/** A bare number that ends its phrase: "it could be 30", "2.90 for 1,000", 旺季30. Anything else after it is what it counts. */
const ENDS_PHRASE = /^\s?(?:$|[,，、.。;；:!！?？)）\n]|(?:左右|上下|行|可以|也|就|的话|都|吗|吧|呢)|(?:in(?!\stotal)|if|at|for|or|to|and|on|when|during|above|over|under|below|each|apiece|but|max|maximum)(?![A-Za-z]))/i;
const QUANTITY_BEFORE = /(?:数量|件数|起订量?|\b(?:qty|quantity|moq|minimum|order))[^,，。;；\n]{0,12}$/i;

/**
 * "The fastest is 20 days, 30 in peak season", 500个3.1美元，1000个2.9: people name a unit or a currency once and
 * leave it out after that. A bare number stands for the full one when that unit was named, and matched, shortly before it.
 */
function elided(full: Scanned[], bare: Scanned[], usedFull: Set<Scanned>, usedBare: Set<Scanned>, text: string, onLink: (full: Scanned, bare: Scanned) => void): void {
  for (const a of full) {
    const [, unit, value] = /^((?:money|measure):[A-Za-z]+:)(\d+(?:\.\d+)?)$/.exec(a.figure.key) ?? [];
    if (unit === undefined || a.tier !== 'strong' || usedFull.has(a)) continue;
    const b = bare.find((x) => {
      if (usedBare.has(x) || x.tier !== 'strong' || x.counts !== undefined || x.figure.key !== `number:${value}`) return false;
      const { start, end } = x.figure;
      return ENDS_PHRASE.test(text.slice(end, end + 12)) && !QUANTITY_BEFORE.test(text.slice(Math.max(0, start - 24), start))
        && bare.some((y) => usedBare.has(y) && y.figure.key.startsWith(unit) && y.figure.end <= start && start - y.figure.end <= 60);
    });
    if (!b) continue;
    usedBare.add(b);
    // From here on it is a price or a time like the others, so that two of them cannot trade places unseen.
    onLink(a, { ...b, figure: { ...b.figure, kind: a.figure.kind, key: a.figure.key, display: a.figure.display } });
  }
}

/**
 * 长30宽20高15cm may become "30 cm long, 20 cm wide and 15 cm high", and 三七开 may become
 * "30% deposit, 70% balance". Accept that when every part is there, in the same order.
 */
function splitParts(
  wholes: Scanned[], others: Scanned[], usedWholes: Set<Scanned>, usedOthers: Set<Scanned>, onPair: (whole: Figure, part: Figure) => void,
): void {
  for (const whole of wholes) {
    if (!whole.parts || usedWholes.has(whole)) continue;
    const match: Scanned[] = [];
    for (const other of others) {
      const wanted = whole.parts[match.length];
      if (wanted === undefined) break;
      if (!usedOthers.has(other) && other.tier !== 'hidden' && keysOf(other).includes(wanted)) match.push(other);
    }
    if (match.length !== whole.parts.length) continue;
    usedWholes.add(whole);
    for (const part of match) {
      usedOthers.add(part);
      onPair(whole.figure, part.figure);
    }
  }
}
