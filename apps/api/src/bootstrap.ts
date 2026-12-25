import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import { ENV, type Env } from './core/env.js';
import { Storable } from './core/storable.js';
import { RedisIoAdapter } from './realtime/redis-io.adapter.js';

/** Shared by the server and the tests, so tests run the real middleware. */
export function configureApp(app: NestExpressApplication): RedisIoAdapter {
  const env = app.get<Env>(ENV);
  app.setGlobalPrefix('api');
  // Only believe forwarded addresses added by the proxies we name, so visitors cannot fake their IP.
  app.set('trust proxy', env.TRUST_PROXY || false);
  app.disable('x-powered-by');
  app.useBodyParser('json', { limit: '256kb' });
  app.use(cookieParser());
  // Answers belong to one person and are never kept by a browser or proxy. Files set their own rule.
  app.use((_req: Request, res: Response, next: NextFunction) => { res.set({ 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' }); next(); });
  app.useGlobalPipes(new Storable());
  app.enableShutdownHooks();
  const sockets = new RedisIoAdapter(app, env);
  app.useWebSocketAdapter(sockets);
  // Lists every route, administrator routes included, so a public site keeps it to itself.
  if (env.NODE_ENV === 'development') {
    const doc = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('Zelo API').setDescription('Sign in through /api/auth/login; the session is kept in a cookie. Money is in integer minor units.').setVersion('1').addCookieAuth('zelo_session').build());
    SwaggerModule.setup('api/docs', app, doc);
  }
  return sockets;
}
