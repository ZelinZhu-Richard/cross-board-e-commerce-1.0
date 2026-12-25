/** Round steps for a money axis: 1, 2, 2.5 or 5 times a power of ten, three or four of them, reaching past the largest value. */
export function axisTicks(max: number): number[] {
  if (max <= 0) return [0];
  const rough = max / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough)!;
  return Array.from({ length: Math.ceil(max / step - 1e-9) + 1 }, (_, i) => i * step);
}

/** Room a label takes at 12 px: Chinese characters are as wide as they are tall, digits and letters about 0.6 of that. */
export const labelWidth = (text: string) => [...text].reduce((w, c) => w + (/\p{Script=Han}/u.test(c) ? 12 : 7.5), 0);
/**
 * Which days get a date below the bars. The last one always does and ends at the right edge, so it reaches further left than
 * the others, which stand centered. `widest` is the width of the longest label.
 */
export function labelledDays(days: number, slot: number, widest: number): number[] {
  const gap = 12;
  const every = Math.max(1, Math.ceil((widest + gap) / slot));
  const out = [days - 1];
  for (let i = days - 2; i >= 0; i--) {
    const next = out[0]!;
    if (next === days - 1 ? slot * (i + 0.5) + widest / 2 + gap <= slot * days - widest : next - i >= every) out.unshift(i);
  }
  return out;
}
