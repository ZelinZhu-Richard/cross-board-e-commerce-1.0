import { Controller, Inject, Logger, Post } from '@nestjs/common';
import { ConnectedSocket, MessageBody, SubscribeMessage, WebSocketGateway, type OnGatewayConnection, type OnGatewayDisconnect, type OnGatewayInit } from '@nestjs/websockets';
import type { Socket } from 'socket.io';
import { Me, type Actor } from '../auth/session.js';
import { ENV, type Env } from '../core/env.js';
import { secretToken, sha256 } from '../core/ids.js';
import { PrismaService } from '../core/prisma.js';
import { RedisService } from '../core/redis.js';
import { orgRoom, RealtimeService, sessionRoom, userRoom, type ZeloServer } from './realtime.service.js';

/** Browser tabs one person can keep connected. Every connection costs a check each 30 seconds. */
const MAX_SOCKETS = 20;
/** "Is typing" notices one connection can send in a second. The page sends one every few seconds. */
const TYPING_PER_SECOND = 2;
/** Conversations a connection has asked about, allowed and refused. */
const MAX_REMEMBERED = 500;

/** The two companies of a conversation, null when it is not one of this company, and whether "typing" was sent there. */
type Seen = Map<string, { companies: Promise<{ buyerOrgId: string; supplierOrgId: string } | null>; typing: boolean }>;
interface TicketData { userId: string; orgId: string | null; name: string; sessionId: string }

@Controller('realtime')
export class RealtimeController {
  constructor(private readonly redis: RedisService) {}
  /** Swap the session for a one-time pass, so no long-lived secret is ever handed to page scripts. */
  @Post('ticket')
  async ticket(@Me() actor: Actor) {
    await this.redis.limit('ticket', actor.userId, 60, 60);
    const ticket = secretToken();
    const data: TicketData = { userId: actor.userId, orgId: actor.org?.id ?? null, name: actor.name, sessionId: actor.sessionId };
    await this.redis.client.set(this.redis.key('ticket', sha256(ticket)), JSON.stringify(data), 'EX', 30);
    return { ticket };
  }
}

@WebSocketGateway()
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  private readonly log = new Logger('Realtime');
  private readonly beats = new Map<string, NodeJS.Timeout>();
  constructor(private readonly realtime: RealtimeService, private readonly redis: RedisService, private readonly prisma: PrismaService, @Inject(ENV) private readonly env: Env) {}

  afterInit(server: ZeloServer) {
    this.realtime.attach(server);
    server.use((socket, next) => {
      const origin = socket.handshake.headers.origin;
      if (origin && !this.env.WEB_ORIGIN.includes(origin)) return next(new Error('ORIGIN'));
      const ticket: unknown = socket.handshake.auth.ticket;
      if (typeof ticket !== 'string' || !ticket) return next(new Error('TICKET'));
      this.redeem(ticket).then(async (data) => {
        if (!data) return next(new Error('TICKET'));
        if ((await this.realtime.connections(data.userId)) >= MAX_SOCKETS) return next(new Error('TOO_MANY'));
        Object.assign(socket.data, data);
        next();
      }, () => next(new Error('UNAVAILABLE')));
    });
  }

  private async redeem(ticket: string): Promise<TicketData | null> {
    const raw = await this.redis.client.getdel(this.redis.key('ticket', sha256(ticket)));
    const data = raw ? (JSON.parse(raw) as TicketData) : null;
    return data && (await this.stillAllowed(data)) ? data : null;
  }
  /** Signed in, not disabled, and still in the company whose room they are in. */
  private async stillAllowed({ userId, orgId, sessionId }: TicketData) {
    return (await this.prisma.session.count({ where: { id: sessionId, userId, expiresAt: { gt: new Date() }, user: { disabledAt: null, ...(orgId ? { memberships: { some: { orgId } } } : {}) } } })) > 0;
  }

  async handleConnection(socket: Socket) {
    const { userId, orgId, sessionId } = socket.data as TicketData;
    await socket.join([userRoom(userId), sessionRoom(sessionId), ...(orgId ? [orgRoom(orgId)] : [])]);
    // Checked again after joining: a removal in between disconnects by room and would have missed this socket.
    if (!(await this.stillAllowed(socket.data as TicketData).catch(() => false))) { socket.disconnect(true); return; }
    await this.realtime.markOnline(userId, socket.id).catch((e: Error) => this.log.warn(e.message));
    // Counted again once it is in the list: many opened at the same moment all saw room for one more.
    if ((await this.realtime.openedBefore(userId, socket.id).catch(() => 0)) >= MAX_SOCKETS) { socket.disconnect(true); return; }
    this.beats.set(socket.id, setInterval(() => void this.beat(socket), 30_000));
    if (orgId) await this.announce(orgId, true);
  }

  async handleDisconnect(socket: Socket) {
    clearInterval(this.beats.get(socket.id));
    this.beats.delete(socket.id);
    const { userId, orgId } = socket.data as Partial<TicketData>;
    if (!userId) return;
    await this.realtime.markOffline(userId, socket.id).catch(() => undefined);
    if (!orgId) return;
    const members = await this.prisma.membership.findMany({ where: { orgId }, select: { userId: true } }).catch(() => []);
    if (!(await this.realtime.online(members.map((m) => m.userId))).size) await this.announce(orgId, false);
  }

  /** Refresh presence and drop sockets whose session ended elsewhere. */
  private async beat(socket: Socket) {
    const { userId } = socket.data as TicketData;
    try {
      if (!(await this.stillAllowed(socket.data as TicketData))) { socket.disconnect(true); return; }
      await this.realtime.markOnline(userId, socket.id);
    } catch (e) { this.log.warn((e as Error).message); }
  }

  private async announce(orgId: string, online: boolean) {
    const rows = await this.prisma.conversation.findMany({ where: { OR: [{ buyerOrgId: orgId }, { supplierOrgId: orgId }] }, select: { buyerOrgId: true, supplierOrgId: true }, orderBy: { lastMessageAt: 'desc' }, take: 200 }).catch(() => []);
    for (const other of new Set(rows.map((r) => (r.buyerOrgId === orgId ? r.supplierOrgId : r.buyerOrgId)))) this.realtime.toOrg(other, 'presence', { orgId, online });
  }

  @SubscribeMessage('conversation:typing')
  async typing(@ConnectedSocket() socket: Socket, @MessageBody() body: unknown) {
    const { userId, orgId, name } = socket.data as TicketData;
    const { conversationId, typing } = (body ?? {}) as { conversationId?: unknown; typing?: unknown };
    if (!orgId || typeof conversationId !== 'string' || conversationId.length > 64) return;
    const data = socket.data as { access?: Seen; typed?: { since: number; count: number } };
    const seen = (data.access ??= new Map());
    let c = seen.get(conversationId);
    if (typing === true) {
      const now = Date.now();
      if (!data.typed || now - data.typed.since >= 1000) data.typed = { since: now, count: 0 };
      if (++data.typed.count > TYPING_PER_SECOND) return;
    } else if (!c?.typing) return; // Nothing to take back. "Stopped" after a "typing" that went out always goes out too.
    if (!c) {
      const companies = this.prisma.conversation.findFirst({ where: { id: conversationId, OR: [{ buyerOrgId: orgId }, { supplierOrgId: orgId }] }, select: { buyerOrgId: true, supplierOrgId: true } });
      if (seen.size >= MAX_REMEMBERED) seen.delete(seen.keys().next().value!);
      seen.set(conversationId, (c = { companies: Promise.resolve(companies).catch(() => { seen.delete(conversationId); return null; }), typing: false }));
    }
    // Noted before waiting for the database, so that a quick "stopped" is not taken for one too many.
    c.typing = typing === true;
    const companies = await c.companies;
    if (companies) this.realtime.toConversation(companies, 'conversation:typing', { conversationId, userId, orgId, name, typing: typing === true });
  }
}
