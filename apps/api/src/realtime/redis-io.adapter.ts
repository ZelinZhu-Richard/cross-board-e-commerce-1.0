import type { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import { Redis } from 'ioredis';
import type { Server, ServerOptions } from 'socket.io';
import type { Env } from '../core/env.js';

/** Lets several API processes share one set of rooms. */
export class RedisIoAdapter extends IoAdapter {
  private readonly pub: Redis;
  private readonly sub: Redis;
  constructor(app: INestApplicationContext, private readonly env: Env) {
    super(app);
    this.pub = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
    this.sub = this.pub.duplicate();
    for (const c of [this.pub, this.sub]) c.on('error', () => undefined);
  }
  override createIOServer(port: number, options?: ServerOptions): Server {
    const server = super.createIOServer(port, { ...options, cors: { origin: this.env.WEB_ORIGIN }, maxHttpBufferSize: 16_384 } as ServerOptions) as Server;
    server.adapter(createAdapter(this.pub, this.sub, { key: `${this.env.REDIS_PREFIX}:io` }));
    return server;
  }
  async closeRedis() { await Promise.allSettled([this.pub.quit(), this.sub.quit()]); }
}
