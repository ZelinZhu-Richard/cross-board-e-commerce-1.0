import { Inject, Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';
import { AppError } from './errors.js';
import { ENV, type Env } from './env.js';

@Injectable()
export class RedisService implements OnModuleDestroy {
  readonly client: Redis;
  private readonly log = new Logger('Redis');
  constructor(@Inject(ENV) private readonly env: Env) {
    this.client = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 2 });
    this.client.on('error', (e: Error) => this.log.warn(e.message));
  }
  key(...parts: string[]) {
    return [this.env.REDIS_PREFIX, ...parts].join(':');
  }
  /** Fixed-window limit. Throws RATE_LIMITED once `max` calls were made in the window. */
  async limit(name: string, subject: string, max: number, windowSeconds: number) {
    const key = this.key('limit', name, subject, String(Math.floor(Date.now() / 1000 / windowSeconds)));
    const results = await this.client.multi().incr(key).expire(key, windowSeconds).exec();
    if (Number(results?.[0]?.[1] ?? 0) > max) throw new AppError('RATE_LIMITED', 'Too many requests');
  }
  async onModuleDestroy() {
    await this.client.quit().catch(() => undefined);
  }
}
