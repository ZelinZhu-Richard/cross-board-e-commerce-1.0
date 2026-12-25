import { describe, expect, it } from 'vitest';
import type { ArgumentsHost } from '@nestjs/common';
import { ErrorFilter } from '../src/core/errors.js';

/** What a caller gets for an error thrown anywhere in the API. */
function answer(error: unknown) {
  const out = { status: 0, body: {} as unknown };
  const res = { headersSent: false, status(s: number) { out.status = s; return res; }, json(b: unknown) { out.body = b; } };
  new ErrorFilter().catch(error, { getType: () => 'http', switchToHttp: () => ({ getResponse: () => res }) } as unknown as ArgumentsHost);
  return out;
}

describe('errors nobody planned for', () => {
  it('says "busy" when the database cannot take the request, so that it is tried again', () => {
    for (const error of [Object.assign(new Error('Unable to start a transaction in the given time.'), { code: 'P2028' }), new Error('timeout exceeded when trying to connect'), Object.assign(new Error('x'), { code: 'ECONNREFUSED' })]) {
      expect(answer(error)).toMatchObject({ status: 503, body: { code: 'BUSY' } });
    }
  });
  it('keeps every other fault an internal error and tells nothing about it', () => {
    expect(answer(Object.assign(new Error('secret table'), { code: 'P2010' }))).toEqual({ status: 500, body: { code: 'INTERNAL', message: 'Internal error' } });
    expect(answer('odd')).toMatchObject({ status: 500 });
  });
});
