import { Controller, Get, Global, Injectable, Module, Post } from '@nestjs/common';
import type { NotificationType, NotificationView } from '@zelo/shared';
import { z } from 'zod';
import { Me, type Actor } from '../auth/session.js';
import { PrismaService } from '../core/prisma.js';
import { ZBody } from '../core/validate.js';
import type { Notification } from '../generated/prisma/client.js';
import { RealtimeService } from '../realtime/realtime.service.js';

const view = (n: Notification): NotificationView => ({ id: n.id, type: n.type as NotificationType, params: n.params as NotificationView['params'], href: n.href, read: n.readAt !== null, createdAt: n.createdAt.toISOString() });

@Injectable()
export class NotificationService {
  constructor(private readonly prisma: PrismaService, private readonly realtime: RealtimeService) {}

  /** Tell everyone in a company, except the person who did it. Call after the transaction commits. */
  async toOrg(orgId: string, type: NotificationType, params: NotificationView['params'], href: string, exceptUserId?: string) {
    const members = await this.prisma.membership.findMany({ where: { orgId, userId: { not: exceptUserId } }, select: { userId: true } });
    await Promise.all(members.map((m) => this.toUser(m.userId, type, params, href)));
  }
  async toUser(userId: string, type: NotificationType, params: NotificationView['params'], href: string) {
    const n = await this.prisma.notification.create({ data: { userId, type, params, href } });
    this.realtime.toUser(userId, 'notification', view(n));
  }
  /** One unread NEW_MESSAGE per conversation and person: later messages refresh it instead of piling up. */
  async newMessage(userIds: string[], params: { from: string; subject: string }, href: string) {
    await Promise.all(userIds.map(async (userId) => {
      const open = await this.prisma.notification.findFirst({ where: { userId, type: 'NEW_MESSAGE', href, readAt: null } });
      if (!open) return this.toUser(userId, 'NEW_MESSAGE', params, href);
      const n = await this.prisma.notification.update({ where: { id: open.id }, data: { params, createdAt: new Date() } });
      this.realtime.toUser(userId, 'notification', view(n));
    }));
  }
  async markHrefRead(userId: string, href: string) {
    await this.prisma.notification.updateMany({ where: { userId, href, readAt: null }, data: { readAt: new Date() } });
  }
}

const readSchema = z.object({ ids: z.array(z.string().max(64)).max(200).optional() });

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly prisma: PrismaService) {}
  @Get()
  async list(@Me() actor: Actor) {
    // Unread ones first when choosing which 100 to send, so one that still counts in the bell can always be opened.
    const rows = await this.prisma.notification.findMany({ where: { userId: actor.userId }, orderBy: [{ readAt: { sort: 'desc', nulls: 'first' } }, { createdAt: 'desc' }], take: 100 });
    return rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).map(view);
  }
  @Post('read')
  async read(@Me() actor: Actor, @ZBody(readSchema) body: z.output<typeof readSchema>) {
    await this.prisma.notification.updateMany({ where: { userId: actor.userId, readAt: null, ...(body.ids ? { id: { in: body.ids } } : {}) }, data: { readAt: new Date() } });
    return { ok: true };
  }
}

@Global()
@Module({ controllers: [NotificationsController], providers: [NotificationService], exports: [NotificationService] })
export class NotificationsModule {}
