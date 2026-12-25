import type { PipeTransform } from '@nestjs/common';
import { notFound } from '../core/errors.js';

/** An id or slug from the address. Anything that could not be one is simply not found, and never reaches the database. */
export class Key implements PipeTransform<string, string> {
  transform(value: string) {
    if (!/^[\w-]{1,120}$/.test(value)) throw notFound();
    return value;
  }
}
