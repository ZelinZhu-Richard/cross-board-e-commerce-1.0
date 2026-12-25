import { Injectable, type OnModuleDestroy } from '@nestjs/common';
import type { ClientToServerEvents, ServerToClientEvents } from '@zelo/shared';
import type { Server } from 'socket.io';
import { RedisService } from '../core/redis.js';

export type ZeloServer = Server<ClientToServerEvents, ServerToClientEvents>;
type Event = keyof ServerToClientEvents;
export const orgRoom = (id: string) => `org:${id}`;
export const sessionRoom = (id: string) => `session:${id}`;
export const userRoom = (id: string) => `user:${id}`;

/**
 * Sends live updates. Every socket sits in its user room and its company room, so a message to a
 * conversation goes to the two companies in it and nobody else.
 */
@Injectable()
export class RealtimeService implements OnModuleDestroy {
  private server: ZeloServer | null = null;
  constructor(private readonly redis: RedisService) {}

  attach(server: ZeloServer) { this.server = server; }

  toConversation<E extends Event>(c: { buyerOrgId: string; supplierOrgId: string }, event: E, ...args: Parameters<ServerToClientEvents[E]>) {
    this.server?.to([orgRoom(c.buyerOrgId), orgRoom(c.supplierOrgId)]).emit(event, ...args);
  }
  toOrg<E extends Event>(orgId: string, event: E, ...args: Parameters<ServerToClientEvents[E]>) {
    this.server?.to(orgRoom(orgId)).emit(event, ...args);
  }
  toUser<E extends Event>(userId: string, event: E, ...args: Parameters<ServerToClientEvents[E]>) {
    this.server?.to(userRoom(userId)).emit(event, ...args);
  }
  /** End a person's live connections, for example when their account is disabled or they leave a company. */
  disconnectUser(userId: string) { this.server?.in(userRoom(userId)).disconnectSockets(true); }

  disconnectSession(sessionId: string) { this.server?.in(sessionRoom(sessionId)).disconnectSockets(true); }

  // Presence: one key per open socket, refreshed by a heartbeat, so a crashed server cannot leave people "online".
  private presenceKey(userId: string) { return this.redis.key('online', userId); }
  /** Open connections of one person, on every server. */
  async connections(userId: string) { return this.redis.client.zcount(this.presenceKey(userId), Date.now(), '+inf'); }
  /** Connections this person opened before this one. */
  async openedBefore(userId: string, socketId: string) {
    const key = this.presenceKey(userId);
    const rows = await this.redis.client.multi().zremrangebyscore(key, '-inf', Date.now()).zrank(key, socketId).exec();
    return Number(rows?.[1]?.[1] ?? 0);
  }
  async markOnline(userId: string, socketId: string) {
    const key = this.presenceKey(userId);
    await this.redis.client.multi().zadd(key, Date.now() + 70_000, socketId).expire(key, 120).exec();
  }
  async markOffline(userId: string, socketId: string) { await this.redis.client.zrem(this.presenceKey(userId), socketId); }
  async online(userIds: string[]): Promise<Set<string>> {
    if (!userIds.length) return new Set();
    const pipe = this.redis.client.pipeline();
    for (const id of userIds) pipe.zcount(this.presenceKey(id), Date.now(), '+inf');
    const rows = (await pipe.exec().catch(() => null)) ?? [];
    return new Set(userIds.filter((_, i) => Number(rows[i]?.[1] ?? 0) > 0));
  }
  onModuleDestroy() { this.server = null; }
}
