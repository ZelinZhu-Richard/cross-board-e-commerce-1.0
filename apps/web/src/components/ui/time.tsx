'use client';
import { useSyncExternalStore } from 'react';
import { useLocale } from 'next-intl';

const FORMATS = {
  date: { year: 'numeric', month: 'short', day: 'numeric' },
  day: { month: 'short', day: 'numeric' },
  time: { hour: '2-digit', minute: '2-digit' },
  full: { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' },
} as const satisfies Record<string, Intl.DateTimeFormatOptions>;
export type TimeFormat = keyof typeof FORMATS;

export function formatTime(value: string | Date, format: TimeFormat, locale: string, timeZone?: string) {
  return new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-US', { ...FORMATS[format], ...(locale !== 'zh' && 'hour' in FORMATS[format] && { hour: 'numeric' }), timeZone }).format(new Date(value));
}
const never = () => () => undefined;
/** Shows a moment in the reader's own time zone. The server does not know it, so it renders UTC first. */
export function Time({ value, format = 'date', className }: { value: string; format?: TimeFormat; className?: string }) {
  const locale = useLocale();
  const local = useSyncExternalStore(never, () => true, () => false);
  return <time dateTime={value} className={className}>{formatTime(value, format, locale, local ? undefined : 'UTC')}</time>;
}
