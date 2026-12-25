import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { envSchema } from '../src/core/env.js';

const read = (name: string) => readFileSync(new URL(`../../../${name}`, import.meta.url), 'utf8');
/** Settings with a comment above them, or above the group they stand in. */
function explained(file: string): string[] {
  const out: string[] = [];
  let said = false;
  for (const line of read(file).split('\n')) {
    const name = /^(?:# )?([A-Z][A-Z0-9_]+)=/.exec(line)?.[1];
    if (name) { if (said) out.push(name); } else said = /^# (?!---)/.test(line);
  }
  return out;
}
const compose = read('docker-compose.prod.yml');

it('explains every setting of the API in the example file', () => {
  expect(Object.keys(envSchema.shape).filter((k) => k !== 'NODE_ENV' && !['DATABASE_URL', 'REDIS_URL'].includes(k) && !explained('.env.example').includes(k))).toEqual([]);
});
it('explains every setting the production setup reads, and passes on every setting it explains', () => {
  const reads = new Set([...compose.matchAll(/\$\{([A-Z_]+)/g)].map((m) => m[1]!));
  expect([...reads].sort()).toEqual([...new Set(explained('.env.production.example'))].sort());
});
it('gives the API every setting an operator may want to change in production', () => {
  // Set by the setup itself or by the image, or only for development and tests.
  const fixed = ['REDIS_PREFIX', 'API_PORT', 'STORAGE_DIR', 'DEMO_ADMIN_LOGIN', 'AI_PROVIDER'];
  const api = compose.slice(compose.indexOf('environment: &api'), compose.indexOf('volumes: ["uploads:/data"]'));
  expect(Object.keys(envSchema.shape).filter((k) => !fixed.includes(k) && !new RegExp(`^ +${k}:`, 'm').test(api))).toEqual([]);
});
