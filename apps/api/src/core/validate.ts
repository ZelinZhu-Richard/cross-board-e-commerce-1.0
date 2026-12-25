import { Body, Query, type PipeTransform } from '@nestjs/common';
import { ApiBody, ApiQuery } from '@nestjs/swagger';
import { z } from 'zod';
import { AppError } from './errors.js';

class ZodPipe implements PipeTransform {
  constructor(private readonly schema: z.ZodType) {}
  transform(value: unknown) {
    const result = this.schema.safeParse(value ?? {});
    if (result.success) return result.data;
    const fields: Record<string, string> = {};
    for (const issue of result.error.issues) fields[issue.path.join('.') || '_'] ??= issue.message;
    throw new AppError('VALIDATION', 'Some fields are not valid', fields);
  }
}
const describe = (schema: z.ZodType) => z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any', target: 'openapi-3.0' }) as Record<string, unknown>;

/** Validated request body, also written into the API docs. */
export const ZBody = (schema: z.ZodType): ParameterDecorator => (target, key, index) => {
  Body(new ZodPipe(schema))(target, key, index);
  ApiBody({ schema: describe(schema) })(target, key!, Object.getOwnPropertyDescriptor(target, key!)!);
};
/** Validated query string. */
export const ZQuery = (schema: z.ZodType): ParameterDecorator => (target, key, index) => {
  Query(new ZodPipe(schema))(target, key, index);
  const json = describe(schema) as { properties?: Record<string, object>; required?: string[] };
  for (const [name, s] of Object.entries(json.properties ?? {})) {
    ApiQuery({ name, required: false, schema: s })(target, key!, Object.getOwnPropertyDescriptor(target, key!)!);
  }
};
