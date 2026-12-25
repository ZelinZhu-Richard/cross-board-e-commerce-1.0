import { checkFigures, extractFigures, type Figure, type Locale } from '@zelo/shared';

/**
 * One sentence in both languages, translated rightly and with a wrong number of days. It is content
 * that is always shown in both languages, not interface copy. The marks come out of the same check
 * every message goes through (see test/info.test.ts).
 */
const RIGHT: Record<Locale, string> = {
  en: 'Can you make 1,200 canvas totes, 38 cm wide, at $4.60 each, within 28 days?',
  zh: '能否在28天内生产1,200个帆布托特包？宽38厘米，单价4.60美元。',
};
const WRONG: Record<Locale, string> = { en: RIGHT.en.replace('28 days', '38 days'), zh: RIGHT.zh.replace('28天', '38天') };

export interface Side { locale: Locale; text: string; figures: Figure[]; bad: string[] }
export interface NumberExample { ok: boolean; original: Side; translation: Side; says: { original: string; translation: string } | null }

function compare(written: Locale, target: string): NumberExample {
  const read: Locale = written === 'en' ? 'zh' : 'en';
  const source = RIGHT[written];
  const { ok, missing, unexpected } = checkFigures(source, written, target, read);
  return {
    ok,
    original: { locale: written, text: source, figures: extractFigures(source, written), bad: missing.map((f) => f.key) },
    translation: { locale: read, text: target, figures: extractFigures(target, read), bad: unexpected.map((f) => f.key) },
    says: ok ? null : { original: missing.map((f) => f.raw).join(', '), translation: unexpected.map((f) => f.raw).join(', ') },
  };
}

/** The original is in the reader's own language, so the mistake can be seen by anyone. */
export const numberExamples = (reader: Locale) => {
  const read: Locale = reader === 'en' ? 'zh' : 'en';
  return { right: compare(reader, RIGHT[read]), wrong: compare(reader, WRONG[read]) };
};
