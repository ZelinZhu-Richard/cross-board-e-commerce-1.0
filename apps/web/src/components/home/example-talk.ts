import { checkFigures, type Locale } from '@zelo/shared';

/**
 * The example conversation on the home page. Both languages are always shown, so the text is
 * content, not interface copy. The marked figures are not hand-picked: they come out of the same
 * check that every chat message goes through (see test/example-talk.test.ts).
 */
export const EXAMPLE_PRODUCT = 'mustard-yellow-baseball-cap';
export const EXAMPLE_QUOTE = { quantity: 15_000, unitPrice: 275, currency: 'USD', days: 30 } as const;
export type Side = 'buyer' | 'supplier';
const LANGUAGE: Record<Side, Locale> = { buyer: 'en', supplier: 'zh' };

const TALK: { by: Side; text: Record<Locale, string> }[] = [
  { by: 'buyer', text: { en: 'Can you make 15,000 of these caps with our logo on the front? We hope to pay about $2.60 each.', zh: '这款帽子能做1.5万顶吗？前面要绣我们的标志，单价希望在2.60美元左右。' } },
  { by: 'supplier', text: { zh: '可以做。1.5万顶含绣花，单价2.75美元，收到定金后30天交货。', en: 'Yes. For 15,000 with embroidery it is $2.75 each, ready 30 days after the deposit.' } },
  { by: 'buyer', text: { en: '$2.75 works for us. Please send the quote.', zh: '2.75美元可以接受，请发报价单。' } },
];

/** A stretch of text. `pair` numbers the figure it shares with the other language; `tail` is punctuation that must stay on its line. */
export interface Piece { text: string; pair?: number; tail?: string }
export interface Turn { by: Side; written: Locale; ok: boolean; pieces: Record<Locale, Piece[]>; twins: Record<Locale, string>[] }

function cut(text: string, marks: { start: number; end: number; pair: number }[]): Piece[] {
  const pieces: Piece[] = [];
  let at = 0;
  for (const m of [...marks].sort((a, b) => a.start - b.start)) {
    if (m.start > at) pieces.push({ text: text.slice(at, m.start) });
    const tail = /^[，。、？！,.?!]*/.exec(text.slice(m.end))![0];
    pieces.push({ text: text.slice(m.start, m.end), pair: m.pair, tail });
    at = m.end + tail.length;
  }
  if (at < text.length) pieces.push({ text: text.slice(at) });
  return pieces;
}

export const exampleTalk = (): Turn[] => TALK.map(({ by, text }) => {
  const written = LANGUAGE[by];
  const read: Locale = written === 'en' ? 'zh' : 'en';
  const { ok, pairs } = checkFigures(text[written], written, text[read], read);
  const own = pairs.map((p, pair) => ({ start: p.source.start, end: p.source.end, pair }));
  const other = pairs.map((p, pair) => ({ start: p.target.start, end: p.target.end, pair }));
  return {
    by, written, ok,
    pieces: { [written]: cut(text[written], own), [read]: cut(text[read], other) } as Turn['pieces'],
    twins: pairs.map((p) => ({ [written]: p.source.raw, [read]: p.target.raw }) as Record<Locale, string>),
  };
});
