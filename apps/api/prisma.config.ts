import path from 'node:path';
import { existsSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

const rootEnv = path.join(import.meta.dirname, '../../.env');
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'tsx prisma/seed.ts' },
  // process.env, not env(): `prisma generate` must work without a database, as in CI and Docker builds.
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
