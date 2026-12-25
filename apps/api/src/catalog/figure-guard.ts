import { extractFigures, type Figure, type Locale } from '@zelo/shared';

/** The scanner reads 30*20 as one size but 30x20 as loose numbers, so sizes are written its way first. */
const sizes = (text: string) => text.replace(/(\d)\s*[x×X]\s*(?=\d)/g, '$1*');

/** measure:cm:30x20 also counts as 30 cm and 20 cm, so one side of a size can be quoted alone. */
function keys(f: Figure): string[] {
  const m = /^measure:([^:]+):(.+x.+)$/.exec(f.key);
  return m ? [f.key, ...m[2]!.split('x').map((v) => `measure:${m[1]}:${v}`)] : [f.key];
}

/** Every figure a person really wrote. Read in both languages, because notes often mix them. */
export function knownFigures(texts: string[]): Set<string> {
  return new Set(texts.flatMap((t) => (['en', 'zh'] as const).flatMap((l) => extractFigures(sizes(t), l).flatMap(keys))));
}
/** Figures in AI text that nobody wrote. "One" and 一个 are usually just articles. */
export function inventedFigures(text: string, locale: Locale, known: Set<string>): string[] {
  return extractFigures(sizes(text), locale).filter((f) => f.key !== 'number:1' && !known.has(f.key) && !(keys(f).length > 1 && keys(f).slice(1).every((k) => known.has(k)))).map((f) => f.raw);
}
