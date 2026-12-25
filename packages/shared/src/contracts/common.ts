import { z } from 'zod';
import { LOCALES, type Locale } from '../locale.js';
import { CURRENCIES } from '../money.js';

export const localeSchema = z.enum(LOCALES);
export const currencySchema = z.enum(CURRENCIES);
export const idSchema = z.string().min(1).max(64);
/** Integer minor units (cents, fen). */
export const minorSchema = z.int().min(0).max(2_000_000_000);
export const quantitySchema = z.int().min(1).max(10_000_000);

/** Text held in several languages. */
export type LocalizedText = Partial<Record<Locale, string>>;
export const localizedTextSchema = z.partialRecord(localeSchema, z.string().trim().max(5000));

/** Best available text for a reader, falling back to any language we have. */
export function pickText(text: LocalizedText | null | undefined, locale: Locale): string {
  if (!text) return '';
  return text[locale] || LOCALES.map((l) => text[l]).find(Boolean) || '';
}

/** Every non-2xx API response has this body. `code` is stable and translated by the interface. */
export interface ApiError {
  code: ErrorCode;
  message: string;
  /** Field path to message, for form errors. */
  fields?: Record<string, string>;
}
export const ERROR_CODES = [
  'VALIDATION', 'UNAUTHENTICATED', 'FORBIDDEN', 'NOT_FOUND', 'CONFLICT', 'RATE_LIMITED',
  'EMAIL_TAKEN', 'BAD_CREDENTIALS', 'ACCOUNT_DISABLED', 'INVITE_INVALID',
  'AI_UNAVAILABLE', 'AI_BUDGET_REACHED', 'AI_COMPANY_LIMIT', 'AI_FAILED', 'AI_REFUSED',
  'QUOTE_CHANGED', 'QUOTE_CLOSED', 'QUOTE_EXPIRED', 'NOT_YOUR_TURN',
  'OUT_OF_STOCK', 'BELOW_MOQ', 'CART_EMPTY', 'PRICE_CHANGED', 'UNPAID_LIMIT', 'ORDER_STATE', 'SUPPLIER_SUSPENDED',
  'FILE_TOO_LARGE', 'FILE_TYPE', 'STORAGE_FULL', 'UPLOADS_PAUSED', 'BUSY', 'INTERNAL',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
