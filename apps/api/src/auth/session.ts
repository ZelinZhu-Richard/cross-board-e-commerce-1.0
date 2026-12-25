import { createParamDecorator, Inject, Injectable, SetMetadata, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { isLocale, type Locale } from '@zelo/shared';
import { ENV, type Env } from '../core/env.js';
import { AppError } from '../core/errors.js';
import { secretToken, sha256 } from '../core/ids.js';
import { PrismaService } from '../core/prisma.js';

export const SESSION_COOKIE = 'zelo_session';
const SESSION_DAYS = 30;

/** The signed-in person, as every handler sees them. */
export interface Actor {
  sessionId: string;
  userId: string;
  name: string;
  locale: Locale;
  isAdmin: boolean;
  isDemo: boolean;
  org: { id: string; type: 'BUYER' | 'SUPPLIER'; role: 'OWNER' | 'MANAGER' | 'AGENT' } | null;
}
export type OrgActor = Actor & { org: NonNullable<Actor['org']> };
type AuthedRequest = Request & { actor?: Actor };

/** Route works signed out; the actor may be null. */
export const Public = () => SetMetadata('public', true);
/** Route needs a company account of this type. */
export const Only = (type: 'BUYER' | 'SUPPLIER') => SetMetadata('orgType', type);
export const AdminOnly = () => SetMetadata('adminOnly', true);

/** `@Me() actor: OrgActor` on company routes, `@Me() actor: Actor | null` on public ones. */
export const Me = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<AuthedRequest>().actor ?? null);

@Injectable()
export class SessionService {
  constructor(private readonly prisma: PrismaService, @Inject(ENV) private readonly env: Env) {}

  async start(res: Response, userId: string, orgId: string | null, userAgent?: string) {
    const token = secretToken();
    const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
    await this.prisma.session.create({ data: { tokenHash: sha256(token), userId, orgId, expiresAt, userAgent: userAgent?.slice(0, 300) } });
    res.cookie(SESSION_COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: this.env.NODE_ENV === 'production', path: '/', expires: expiresAt });
  }

  async end(res: Response, sessionId: string) {
    await this.prisma.session.deleteMany({ where: { id: sessionId } });
    res.clearCookie(SESSION_COOKIE, { path: '/' });
  }

  async resolve(token: string | undefined): Promise<Actor | null> {
    if (!token) return null;
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: sha256(token) },
      include: { user: { include: { memberships: { include: { org: { select: { type: true } } } } } } },
    });
    if (!session || session.expiresAt < new Date() || session.user.disabledAt) return null;
    if (Date.now() - session.lastSeenAt.getTime() > 3_600_000) {
      await this.prisma.session.updateMany({ where: { id: session.id }, data: { lastSeenAt: new Date() } });
    }
    const { user } = session;
    // Membership is read every time, so removing someone from a company takes effect at once.
    const m = user.memberships.find((x) => x.orgId === session.orgId);
    return {
      sessionId: session.id, userId: user.id, name: user.name, locale: isLocale(user.locale) ? user.locale : 'en',
      isAdmin: user.platformRole === 'ADMIN', isDemo: user.isDemo,
      org: m ? { id: m.orgId, type: m.org.type, role: m.role } : null,
    };
  }
}

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly sessions: SessionService, @Inject(ENV) private readonly env: Env) {}

  async canActivate(ctx: ExecutionContext) {
    if (ctx.getType() !== 'http') return true;
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const meta = <T>(key: string) => this.reflector.getAllAndOverride<T>(key, [ctx.getHandler(), ctx.getClass()]);

    // Cross-site request forgery: a browser always sends Origin on writes, and it must be ours.
    const origin = req.headers.origin;
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && origin && !this.env.WEB_ORIGIN.includes(origin)) {
      throw new AppError('FORBIDDEN', 'Origin not allowed');
    }
    const actor = await this.sessions.resolve((req.cookies as Record<string, string> | undefined)?.[SESSION_COOKIE]);
    if (actor) req.actor = actor;
    if (meta<boolean>('public')) return true;
    if (!actor) throw new AppError('UNAUTHENTICATED', 'Sign in first');
    if (meta<boolean>('adminOnly')) {
      if (!actor.isAdmin) throw new AppError('FORBIDDEN');
      return true;
    }
    const type = meta<string>('orgType');
    if (type && actor.org?.type !== type) throw new AppError('FORBIDDEN', `Needs a ${type.toLowerCase()} account`);
    return true;
  }
}

export function requireOrg(actor: Actor): OrgActor {
  if (!actor.org) throw new AppError('FORBIDDEN', 'Needs a company account');
  return actor as OrgActor;
}
export function requireRole(actor: OrgActor, ...roles: OrgActor['org']['role'][]) {
  if (!roles.includes(actor.org.role)) throw new AppError('FORBIDDEN', 'Your role cannot do this');
}
