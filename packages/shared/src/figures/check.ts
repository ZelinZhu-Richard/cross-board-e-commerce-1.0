import type { Locale } from '../locale.js';
import { scan } from './scan.js';
import type { Figure, FigureCheck, Scanned, Tier } from './types.js';

const keysOf = (f: Scanned): string[] => [f.figure.key, ...f.alts];

/**
 * Compares the figures of a message with those of its translation. Every strong figure needs a
 * partner of its own on the other side, so a number that appears twice must appear twice.
 */
export function checkFigures(sourceText: string, sourceLocale: Locale, targetText: string, targetLocale: Locale): FigureCheck {
  const source = scan(sourceText, sourceLocale);
  const target = scan(targetText, targetLocale);
  const usedSource = new Set<Scanned>();
  const usedTarget = new Set<Scanned>();
  const pairs: { source: Figure; target: Figure }[] = [];

  const link = (a: Scanned, b: Scanned): void => {
    usedSource.add(a);
    usedTarget.add(b);
    if (a.tier !== 'hidden' || b.tier !== 'hidden') pairs.push({ source: a.figure, target: b.figure });
  };

  const pass = (sourceTiers: Tier[], targetTiers: Tier[], loose: boolean): void => {
    const index = new Map<string, Scanned[]>();
    for (const t of target) {
      if (usedTarget.has(t) || !targetTiers.includes(t.tier)) continue;
      for (const key of loose ? keysOf(t) : [t.figure.key]) {
        const list = index.get(key);
        if (list) list.push(t);
        else index.set(key, [t]);
      }
    }
    // Lists are consumed from the end, so put the first occurrence last.
    for (const list of index.values()) list.reverse();
    for (const a of source) {
      if (usedSource.has(a) || !sourceTiers.includes(a.tier)) continue;
      for (const key of loose ? keysOf(a) : [a.figure.key]) {
        const list = index.get(key);
        while (list?.length && usedTarget.has(list[list.length - 1] as Scanned)) list.pop();
        const b = list?.pop();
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

  const missing = source.filter((f) => f.tier === 'strong' && !usedSource.has(f));
  const unexpected = target.filter((f) => f.tier === 'strong' && !usedTarget.has(f));
  // "third batch" against 第二批: neither is a quantity, but they cannot both be right.
  const ordinalsA = source.filter((f) => f.ordinal && !usedSource.has(f));
  const ordinalsB = target.filter((f) => f.ordinal && !usedTarget.has(f));
  if (ordinalsA.length > 0 && ordinalsB.length > 0) {
    missing.push(...ordinalsA);
    unexpected.push(...ordinalsB);
  }

  const inOrder = (list: Scanned[]): Figure[] => list.map((f) => f.figure).sort((a, b) => a.start - b.start);
  return {
    ok: missing.length === 0 && unexpected.length === 0,
    pairs: pairs.sort((a, b) => a.source.start - b.source.start || a.target.start - b.target.start),
    missing: inOrder(missing),
    unexpected: inOrder(unexpected),
  };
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
