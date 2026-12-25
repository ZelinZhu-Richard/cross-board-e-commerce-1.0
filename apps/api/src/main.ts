import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { configureApp } from './bootstrap.js';
import { ENV, type Env } from './core/env.js';

const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
configureApp(app);
const env = app.get<Env>(ENV);
if (env.NODE_ENV === 'production' && !env.TRUST_PROXY) new Logger('Security').warn('TRUST_PROXY is empty: visitors cannot be told apart by address, so per-address limits are loose. Name the proxy in front of this API.');
await app.listen(Number(process.env.PORT) || env.API_PORT, '0.0.0.0');
