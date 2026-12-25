import path from 'node:path';
import { existsSync } from 'node:fs';
import { z } from 'zod';

const rootEnv = path.join(import.meta.dirname, '../../../../.env');
if (process.env.NODE_ENV !== 'test' && existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const flag = z.enum(['true', 'false']).default('false').transform((v) => v === 'true');

export const envSchema = z.object({
  /** Unset means production, so a forgotten setting can only make things stricter. */
  NODE_ENV: z.enum(['development', 'test', 'production']).default('production'),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  /** Keeps several environments apart on one Redis. */
  REDIS_PREFIX: z.string().default('zelo'),
  /** Allowed browser origins, comma separated. */
  WEB_ORIGIN: z.string().default('http://localhost:3000').transform((v) => v.split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean)),
  API_PORT: z.coerce.number().default(4000),
  /**
   * Proxies whose X-Forwarded-For is believed: names or CIDRs, comma separated. Empty trusts nobody.
   * Name only a proxy that overwrites the header. Next.js does not: it passes on whatever a visitor sent.
   */
  TRUST_PROXY: z.string().trim().default(''),
  STORAGE_DIR: z.string().default(path.join(import.meta.dirname, '../../../../storage')),
  /** File space of one company, in MB. The second is for a company in its first week. */
  UPLOAD_QUOTA_MB: z.coerce.number().min(0).default(1024),
  UPLOAD_QUOTA_NEW_MB: z.coerce.number().min(0).default(200),
  /** Uploads stop for everyone while the disk has less than this left, in MB. The database usually shares that disk. */
  UPLOAD_MIN_FREE_MB: z.coerce.number().min(0).default(1024),
  DEMO_LOGIN: flag,
  /** One-click administrator sign-in. Ignored in production whatever it says. */
  DEMO_ADMIN_LOGIN: flag,
  /** openai, or fake for automated tests. */
  AI_PROVIDER: z.enum(['openai', 'fake']).default('openai'),
  OPENAI_API_KEY: z.string().trim().default(''),
  /** Point at any OpenAI-compatible service. Empty uses OpenAI. */
  AI_BASE_URL: z.string().default(''),
  AI_TRANSLATE_MODEL: z.string().default('gpt-6-luna'),
  AI_ASSIST_MODEL: z.string().default('gpt-6.2-sol'),
  AI_IMAGE_MODEL: z.string().default('gpt-image-2.6-flare'),
  AI_IMAGE_QUALITY: z.enum(['low', 'medium', 'high']).default('medium'),
  /** Draw the product from what is said in the chat, and again when that changes, without anybody asking. */
  AI_AUTO_PICTURES: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
  AI_DAILY_BUDGET_USD: z.coerce.number().min(0).default(5),
  /** The most one company may use of the daily budget, in percent. */
  AI_COMPANY_SHARE_PERCENT: z.coerce.number().min(1).max(100).default(10),
  /** Part of the daily budget, and of each company's share, that only translation of new text may use, in percent. */
  AI_TRANSLATION_RESERVE_PERCENT: z.coerce.number().min(0).max(90).default(30),
});
export type Env = z.output<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const env = envSchema.parse(source);
  if (env.NODE_ENV === 'production' && env.AI_PROVIDER === 'fake') throw new Error('AI_PROVIDER=fake is for tests only');
  return env;
}
export const ENV = Symbol('ENV');
