import type { z } from 'zod';
import { AppError } from '../core/errors.js';

/** PostgreSQL refuses NUL characters and halves of emoji, so drop them instead of failing with a 500. */
export function storable<T>(value: T): T {
  if (typeof value === 'string') return value.replace(/\0|\p{Cs}/gu, '') as T;
  if (Array.isArray(value)) return value.map(storable) as T;
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, storable(v)])) as T;
  return value;
}

/** The same for a whole request, checked again: a title made only of such characters is an empty title. */
export function storableInput<S extends z.ZodType>(schema: S, input: z.output<S>): z.output<S> {
  const result = schema.safeParse(storable(input));
  if (result.success) return result.data;
  throw new AppError('VALIDATION', 'Some fields are not valid', Object.fromEntries(result.error.issues.map((i) => [i.path.join('.') || '_', i.message])));
}
