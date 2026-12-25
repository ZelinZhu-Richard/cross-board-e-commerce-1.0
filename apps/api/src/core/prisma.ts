import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import type { Prisma } from '../generated/prisma/client.js';
import { ENV, type Env } from './env.js';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(@Inject(ENV) env: Env) {
    super({ adapter: new PrismaPg({ connectionString: env.DATABASE_URL, max: env.NODE_ENV === 'test' ? 5 : 15, connectionTimeoutMillis: 8000 }) });
  }
  async onModuleDestroy() {
    await this.$disconnect();
  }
}
/** Pass this around so a helper can join its caller's transaction. */
export type Tx = Prisma.TransactionClient;

export function isUniqueViolation(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { code?: string }).code === 'P2002';
}

/** For `contains`: what a person typed is text, so % and _ stand for themselves and match nothing else. */
export const literally = (typed: string) => typed.replace(/[\\%_]/g, '\\$&');
