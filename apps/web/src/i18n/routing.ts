import { defineRouting } from 'next-intl/routing';
import { createNavigation } from 'next-intl/navigation';
import { DEFAULT_LOCALE, LOCALES } from '@zelo/shared';

export const routing = defineRouting({ locales: LOCALES, defaultLocale: DEFAULT_LOCALE, localePrefix: 'always' });

/** Use these instead of next/link and next/navigation so the language prefix is kept. */
export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing);
