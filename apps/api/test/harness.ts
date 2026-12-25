import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import type { ClientToServerEvents, Me, ServerToClientEvents } from '@zelo/shared';
import pg from 'pg';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import type { FakeAiProvider } from '../src/ai/fake.provider.js';
import { AI_PROVIDER } from '../src/ai/provider.js';
import { PrismaService } from '../src/core/prisma.js';
import { RedisService } from '../src/core/redis.js';

const ADMIN_URL = process.env.TEST_DATABASE_URL ?? 'postgresql://zelo:zelo@localhost:5544/zelo';
const MIGRATIONS = path.join(import.meta.dirname, '../prisma/migrations');
const ORIGIN = 'http://localhost:3000';

export type TestSocket = Socket<ServerToClientEvents, ClientToServerEvents>;
export interface TestUser {
  me: Me;
  get: (p: string) => request.Test;
  post: (p: string, body?: object) => request.Test;
  put: (p: string, body?: object) => request.Test;
  patch: (p: string, body?: object) => request.Test;
  delete: (p: string) => request.Test;
  upload: (p: string, data: Buffer, name: string) => request.Test;
  socket: () => Promise<TestSocket>;
}
export interface TestApp {
  app: NestExpressApplication;
  prisma: PrismaService;
  ai: FakeAiProvider;
  url: string;
  guest: Omit<TestUser, 'me' | 'socket'>;
  /** Registers a new account. Pass inviteToken to join a company. */
  user: (type: 'BUYER' | 'SUPPLIER', opts?: { locale?: 'en' | 'zh'; name?: string; inviteToken?: string }) => Promise<TestUser>;
  close: () => Promise<void>;
}

/** The real app on its own throwaway database and Redis prefix, so test files can run side by side. */
export async function startTestApp(overrides: Record<string, string> = {}): Promise<TestApp> {
  const name = `zelo_test_${randomBytes(6).toString('hex')}`;
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  const url = new URL(ADMIN_URL);
  url.pathname = `/${name}`;
  const db = new pg.Client({ connectionString: url.toString() });
  await db.connect();
  for (const dir of readdirSync(MIGRATIONS).filter((d) => /^\d/.test(d)).sort()) await db.query(readFileSync(path.join(MIGRATIONS, dir, 'migration.sql'), 'utf8'));
  await db.end();
  const storage = mkdtempSync(path.join(tmpdir(), 'zelo-test-'));
  Object.assign(process.env, { NODE_ENV: 'test', DATABASE_URL: url.toString(), REDIS_URL: process.env.TEST_REDIS_URL ?? 'redis://localhost:6390', REDIS_PREFIX: name, WEB_ORIGIN: ORIGIN, STORAGE_DIR: storage, AI_PROVIDER: 'fake', AI_AUTO_PICTURES: 'false', OPENAI_API_KEY: '', DEMO_LOGIN: 'true', DEMO_ADMIN_LOGIN: 'true', AI_DAILY_BUDGET_USD: '5', ...overrides });

  const { AppModule } = await import('../src/app.module.js');
  const { configureApp } = await import('../src/bootstrap.js');
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = mod.createNestApplication<NestExpressApplication>({ bodyParser: false, logger: process.env.TEST_LOG ? undefined : ['fatal'] });
  const sockets = configureApp(app);
  await app.listen(0, '127.0.0.1');
  const base = `http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}`;
  const opened: TestSocket[] = [];

  const client = (cookie?: string) => {
    const make = (method: 'get' | 'post' | 'put' | 'patch' | 'delete', p: string) => {
      const r = request(base)[method](`/api${p}`).set('Origin', ORIGIN);
      return cookie ? r.set('Cookie', cookie) : r;
    };
    return {
      get: (p: string) => make('get', p), post: (p: string, body: object = {}) => make('post', p).send(body), put: (p: string, body: object = {}) => make('put', p).send(body),
      patch: (p: string, body: object = {}) => make('patch', p).send(body), delete: (p: string) => make('delete', p),
      upload: (p: string, data: Buffer, file: string) => make('post', p).attach('file', data, file),
    };
  };
  const guest = client();
  let n = 0;
  return {
    app, prisma: app.get(PrismaService), ai: app.get(AI_PROVIDER), url: base, guest,
    async user(type, opts = {}) {
      n += 1;
      const label = opts.name ?? `${type.toLowerCase()} ${n}`;
      const res = await guest.post('/auth/register', { name: label, email: `u${n}@example.test`, password: `pw-${name}-${n}`, locale: opts.locale ?? (type === 'BUYER' ? 'en' : 'zh'), ...(opts.inviteToken ? { inviteToken: opts.inviteToken } : { accountType: type, companyName: `${label} Co` }) });
      if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
      const c = client(String(res.headers['set-cookie']).split(';')[0]);
      return {
        ...c, me: res.body as Me,
        async socket() {
          const s: TestSocket = io(base, { transports: ['websocket'], forceNew: true, reconnection: false, auth: { ticket: (await c.post('/realtime/ticket')).body.ticket } });
          opened.push(s);
          await new Promise<void>((resolve, reject) => { s.once('connect', resolve); s.once('connect_error', reject); });
          return s;
        },
      };
    },
    async close() {
      for (const s of opened) s.disconnect();
      const redis = app.get(RedisService);
      await app.close();
      await sockets.closeRedis();
      const { Redis } = await import('ioredis');
      const cleaner = new Redis(process.env.REDIS_URL!);
      const keys = await cleaner.keys(`${name}*`);
      if (keys.length) await cleaner.del(...keys);
      await cleaner.quit();
      void redis;
      await admin.query(`DROP DATABASE ${name} WITH (FORCE)`);
      await admin.end();
      rmSync(storage, { recursive: true, force: true });
    },
  };
}

/** Wait until something becomes true, for work that finishes in the background. */
export async function until<T>(check: () => Promise<T | false | null | undefined> | T | false | null | undefined, ms = 8000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await check();
    if (v) return v;
    if (Date.now() > end) throw new Error('Timed out waiting');
    await new Promise((r) => setTimeout(r, 40));
  }
}
/** Collects one kind of live event. */
export function collect<E extends keyof ServerToClientEvents>(s: TestSocket, event: E): Parameters<ServerToClientEvents[E]>[0][] {
  const list: Parameters<ServerToClientEvents[E]>[0][] = [];
  s.on(event, ((x: Parameters<ServerToClientEvents[E]>[0]) => { list.push(x); }) as never);
  return list;
}
