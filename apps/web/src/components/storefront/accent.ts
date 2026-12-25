const channel = (v: number) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };

/** Contrast of a color against white, 1 to 21. Zero when it is not a #rrggbb color. */
export function contrastOnWhite(hex: string): number {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return 0;
  const [r, g, b] = m.slice(1).map((x) => channel(parseInt(x, 16))) as [number, number, number];
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}
/** The factory's own color, only where white letters on it stay readable. */
export const readableAccent = (hex: string) => (contrastOnWhite(hex) >= 4.5 ? hex : null);
