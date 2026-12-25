import type { ArgumentMetadata, PipeTransform } from '@nestjs/common';
import { AppError, notFound } from './errors.js';

const UNSTORABLE = /\u0000|\p{Surrogate}/u;
/** No request body is nested this deep. It also stops a hostile one from exhausting the stack. */
const MAX_DEPTH = 20;

/** Postgres cannot store NUL or half of a surrogate pair. Say so, instead of failing with a server error. */
export function checkStorable(value: unknown, path = '', depth = 0): void {
  if (depth > MAX_DEPTH) throw new AppError('VALIDATION', 'The request is nested too deeply');
  if (typeof value === 'string' && UNSTORABLE.test(value)) throw new AppError('VALIDATION', 'Some fields are not valid', { [path || '_']: 'Contains characters that cannot be saved' });
  if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) checkStorable(v, path ? `${path}.${k}` : k, depth + 1);
}

/** On every route (see bootstrap.ts): an id that could not be one is not found, and no body or search reaches the database unstorable. */
export class Storable implements PipeTransform {
  transform(value: unknown, { type }: ArgumentMetadata) {
    if (type === 'param' && typeof value === 'string' && UNSTORABLE.test(value)) throw notFound();
    if (type === 'body' || type === 'query') checkStorable(value);
    return value;
  }
}
