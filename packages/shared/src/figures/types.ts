export type FigureKind = 'number' | 'money' | 'percent' | 'measure' | 'date' | 'code';

export interface Figure {
  kind: FigureKind;
  /** Exactly `text.slice(start, end)`. */
  raw: string;
  start: number;
  end: number;
  /** Canonical and language-independent, e.g. 'money:CNY:35', 'number:15000', 'measure:cm:42'. */
  key: string;
  /** Short normalised form for people, e.g. '15,000', 'CN¥35', '42 cm'. */
  display: string;
}

export interface FigureCheck {
  ok: boolean;
  pairs: { source: Figure; target: Figure }[];
  /** In the source, not in the target. */
  missing: Figure[];
  /** In the target, not in the source. */
  unexpected: Figure[];
}

/**
 * How much an unmatched figure matters.
 * - strong: must have a partner, otherwise the check fails.
 * - weak: a real but unspecific count ("one piece", 一个). Shown, but may go unmatched.
 * - hidden: probably not a quantity (idiom, ordinal, article). Never shown by extractFigures.
 *   It only exists so that a real figure on the other side can pair with it:
 *   "both styles" and 两款, "3-in-1" and 三合一.
 */
export type Tier = 'strong' | 'weak' | 'hidden';

export interface Scanned {
  figure: Figure;
  tier: Tier;
  /** Other keys that mean the same thing in the other language. */
  alts: string[];
  /** For 30x20x15 cm and 30/70: the keys of the parts, in order. */
  parts?: string[];
  /** 第三, "third": two ordinals that disagree are an error, a lone one is not. */
  ordinal?: boolean;
  /** What a count counts, when the unit says how much that is: 'pair', 'carton'. Set by the check. */
  counts?: string;
}
