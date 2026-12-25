import { LOCALES, type Locale } from '@zelo/shared';

/** All languages, the reader's own first. */
export const readerFirst = (locale: string): Locale[] => [...LOCALES].sort((a, b) => Number(b === locale) - Number(a === locale));
