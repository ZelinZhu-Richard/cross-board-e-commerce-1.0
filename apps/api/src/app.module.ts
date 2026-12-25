import { BullModule } from '@nestjs/bullmq';
import { Controller, Get, Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { AdminModule } from './admin/admin.module.js';
import { AiModule } from './ai/ai.module.js';
import { AssistModule } from './assist/assist.module.js';
import { AuthModule } from './auth/auth.module.js';
import { Public } from './auth/session.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { ChatModule } from './chat/chat.module.js';
import { CoreModule } from './core/core.module.js';
import { ENV, type Env } from './core/env.js';
import { ErrorFilter } from './core/errors.js';
import { PrismaService } from './core/prisma.js';
import { RedisService } from './core/redis.js';
import { DealsModule } from './deals/deals.module.js';
import { DesignsModule } from './designs/designs.module.js';
import { FilesModule } from './files/files.module.js';
import { NotificationsModule } from './notifications/notifications.js';
import { OrdersModule } from './orders/orders.module.js';
import { RealtimeModule } from './realtime/realtime.module.js';

@Controller('health')
class HealthController {
  constructor(private readonly prisma: PrismaService, private readonly redis: RedisService) {}
  @Public() @Get()
  async health() {
    await Promise.all([this.prisma.$queryRaw`SELECT 1`, this.redis.client.ping()]);
    return { ok: true };
  }
}

@Module({
  imports: [
    CoreModule,
    BullModule.forRootAsync({ inject: [ENV], useFactory: (env: Env) => ({ prefix: `${env.REDIS_PREFIX}-jobs`, connection: { url: env.REDIS_URL, maxRetriesPerRequest: null } }) }),
    AiModule, RealtimeModule, NotificationsModule, FilesModule, ChatModule, AuthModule, CatalogModule, DealsModule, DesignsModule, AssistModule, OrdersModule, AdminModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_FILTER, useClass: ErrorFilter }],
})
export class AppModule {}
