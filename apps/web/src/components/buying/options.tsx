'use client';
import { useLocale } from 'next-intl';
import { pickText, type Locale, type VariantView } from '@zelo/shared';

/** "White, M" with a dot of the color. */
export function VariantText({ options }: { options: VariantView['options'] }) {
  const locale = useLocale() as Locale;
  const { hex, ...names } = options.color ?? {};
  const words = [pickText(names, locale), options.size].filter(Boolean);
  if (!words.length) return null;
  return <span className="inline-flex items-center gap-1.5">{hex && <span aria-hidden className="size-3.5 shrink-0 rounded-full border border-line-strong" style={{ background: hex }} />}{words.join(locale === 'zh' ? '，' : ', ')}</span>;
}
export const thumb = (url: string, size = 300) => url.replace('w=1200&h=1200', `w=${size}&h=${size}`);
