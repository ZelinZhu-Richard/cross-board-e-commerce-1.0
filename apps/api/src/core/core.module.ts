import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.js';
import { ENV, loadEnv } from './env.js';
import { PrismaService } from './prisma.js';
import { RedisService } from './redis.js';

@Global()
@Module({
  providers: [{ provide: ENV, useFactory: () => loadEnv() }, PrismaService, RedisService, AuditService],
  exports: [ENV, PrismaService, RedisService, AuditService],
})
export class CoreModule {}
