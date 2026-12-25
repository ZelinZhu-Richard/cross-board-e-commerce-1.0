import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { ENV, type Env } from './core/env.js';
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
  app.enableShutdownHooks();
  const sockets = new RedisIoAdapter(app, env);
  app.useWebSocketAdapter(sockets);
  if (env.NODE_ENV !== 'test') {
    const doc = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('Zelo API').setDescription('Sign in through /api/auth/login; the session is kept in a cookie. Money is in integer minor units.').setVersion('1').addCookieAuth('zelo_session').build());
    SwaggerModule.setup('api/docs', app, doc);
  }
  return sockets;
}
