import { Inject, Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import type { InvitePreview, Me, MemberRole, PublicConfig, registerSchema, updateMeSchema } from '@zelo/shared';
import type { Response } from 'express';
import type { z } from 'zod';
import { AiService } from '../ai/ai.service.js';
import { ChatService } from '../chat/chat.service.js';
import { AuditService } from '../core/audit.js';
import { ENV, type Env } from '../core/env.js';
import { AppError } from '../core/errors.js';
import { secretToken, sha256, slugify } from '../core/ids.js';
import { isUniqueViolation, PrismaService, type Tx } from '../core/prisma.js';
import { RedisService } from '../core/redis.js';
import { asCurrency, text } from '../core/views.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { SessionService, type Actor } from './session.js';

/** OWASP-recommended argon2id settings. */
const ARGON = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };
export const hashPassword = (p: string) => hash(p, ARGON);
/** How long a place someone signed in from is remembered, as a hash only. */
const KNOWN_ADDRESS_SECONDS = 90 * 86_400;
/** Fixed demo accounts, made by the seed. They have no password, so only the demo button opens them. */
export const DEMO_EMAILS = { buyer: 'buyer@demo.zelo.test', supplier: 'supplier@demo.zelo.test', admin: 'admin@demo.zelo.test' } as const;

@Injectable()
export class AuthService {
  // Checked when an email is unknown, so timing does not reveal which emails have accounts.
  private readonly decoy = hashPassword(secretToken());
  constructor(private readonly prisma: PrismaService, private readonly sessions: SessionService, private readonly redis: RedisService, private readonly audit: AuditService, private readonly ai: AiService, private readonly chat: ChatService, private readonly realtime: RealtimeService, @Inject(ENV) private readonly env: Env) {}

  config(): PublicConfig {
    const demo = this.env.DEMO_LOGIN;
    return { demoLogin: { buyer: demo, supplier: demo, admin: demo && this.env.DEMO_ADMIN_LOGIN && this.env.NODE_ENV !== 'production' }, ai: { text: this.ai.available, images: this.ai.available }, payments: 'SIMULATED' };
  }

  async register(input: z.output<typeof registerSchema>, res: Response, meta: { ip: string; userAgent?: string }) {
    await this.redis.limit('register', meta.ip, this.perAddress(20), 3600);
    const passwordHash = await hashPassword(input.password);
    try {
      const { userId, orgId } = await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({ data: { name: input.name, email: input.email, passwordHash, locale: input.locale, currency: input.locale === 'zh' ? 'CNY' : 'USD' } });
        if (input.inviteToken) return { userId: user.id, orgId: await this.takeInvite(tx, input.inviteToken, user.id) };
        const name = input.companyName || input.name;
        const org = await tx.organization.create({
          data: {
            type: input.accountType!, name, names: { [input.locale]: name }, slug: slugify(name, input.accountType === 'SUPPLIER' ? 'factory' : 'company'), country: input.country ?? (input.locale === 'zh' ? 'CN' : 'US'),
            members: { create: { userId: user.id, role: 'OWNER' } }, supplier: input.accountType === 'SUPPLIER' ? { create: {} } : undefined,
          },
        });
        return { userId: user.id, orgId: org.id };
      });
      await this.sessions.start(res, userId, orgId, meta.userAgent);
      return this.me(userId, orgId);
    } catch (e) {
      if (isUniqueViolation(e)) throw new AppError('EMAIL_TAKEN', 'Email already registered', { email: 'Already registered' });
      throw e;
    }
  }

  /** Without a named proxy every visitor seems to come from the web server, so one busy person must not lock out the rest. */
  private perAddress(max: number) { return this.env.TRUST_PROXY ? max : max * 50; }
  private async makerMayInvite(tx: Tx, invite: { createdBy: string; orgId: string; role: MemberRole }) {
    const maker = await tx.membership.findUnique({ where: { userId_orgId: { userId: invite.createdBy, orgId: invite.orgId } }, include: { user: { select: { disabledAt: true } } } });
    return !!maker && !maker.user.disabledAt && maker.role !== 'AGENT' && (invite.role !== 'MANAGER' || maker.role === 'OWNER');
  }
  private async takeInvite(tx: Tx, token: string, userId: string): Promise<string> {
    // The conditional update is the lock: only one person can use a link.
    const invite = await tx.invite.findUnique({ where: { tokenHash: sha256(token) } });
    const taken = invite && (await tx.invite.updateMany({ where: { id: invite.id, acceptedAt: null, expiresAt: { gt: new Date() } }, data: { acceptedAt: new Date() } }));
    if (!invite || !taken?.count) throw new AppError('INVITE_INVALID');
    // The link is only as good as its maker: they must still be allowed to invite for this role.
    if (!(await this.makerMayInvite(tx, invite))) throw new AppError('INVITE_INVALID');
    await tx.membership.create({ data: { userId, orgId: invite.orgId, role: invite.role } });
    await this.audit.write(userId, 'team.join', invite.orgId, { role: invite.role }, tx);
    return invite.orgId;
  }

  async login(email: string, password: string, res: Response, meta: { ip: string; userAgent?: string }) {
    // Only failures count, per email and address together: whoever guesses locks out themselves, not the owner of the email.
    // The limit for the email alone is for guessing from many addresses at once, and never applies where its owner has signed in before.
    const pair = sha256(`${email}|${meta.ip}`);
    const known = this.redis.key('signed-in-from', pair);
    const counted = [await this.redis.limit('login-pair', pair, 10, 900), await this.redis.limit('login-ip', meta.ip, this.perAddress(100), 900)];
    if (!(await this.redis.client.exists(known))) counted.push(await this.redis.limit('login-email', sha256(email), 100, 3600));
    const user = await this.prisma.user.findUnique({ where: { email }, include: { memberships: { orderBy: { createdAt: 'asc' }, take: 1 } } });
    const ok = await verify(user?.passwordHash ?? (await this.decoy), password).catch(() => false);
    if (!user?.passwordHash || !ok) throw new AppError('BAD_CREDENTIALS');
    await Promise.all([...counted.map((c) => this.redis.forgive(c)), this.redis.client.set(known, '1', 'EX', KNOWN_ADDRESS_SECONDS)]);
    if (user.disabledAt) throw new AppError('ACCOUNT_DISABLED');
    const orgId = user.memberships[0]?.orgId ?? null;
    await this.sessions.start(res, user.id, orgId, meta.userAgent);
    return this.me(user.id, orgId);
  }

  async demo(as: keyof typeof DEMO_EMAILS, res: Response, meta: { ip: string; userAgent?: string }) {
    if (!this.config().demoLogin[as]) throw new AppError('NOT_FOUND', 'Demo sign-in is off');
    await this.redis.limit('demo', meta.ip, this.perAddress(60), 3600);
    const user = await this.prisma.user.findUnique({ where: { email: DEMO_EMAILS[as] }, include: { memberships: { take: 1 } } });
    if (!user) throw new AppError('NOT_FOUND', 'Demo data is not loaded');
    const orgId = user.memberships[0]?.orgId ?? null;
    await this.sessions.start(res, user.id, orgId, meta.userAgent);
    return this.me(user.id, orgId);
  }

  async me(userId: string, orgId: string | null): Promise<Me> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { memberships: { where: { orgId: orgId ?? '' }, include: { org: true } } } });
    const m = user.memberships[0];
    const org = m ? { id: m.org.id, type: m.org.type, slug: m.org.slug, name: m.org.name, names: text(m.org.names), role: m.role, ...(m.org.suspendedAt ? { suspended: { reason: m.org.suspendReason ?? '' } } : {}) } : null;
    const [notifications, cartCount, unread] = await Promise.all([
      this.prisma.notification.count({ where: { userId, readAt: null } }),
      this.prisma.cartItem.count({ where: { userId } }),
      org ? this.chat.unreadByConversation({ userId, org }) : Promise.resolve(new Map<string, number>()),
    ]);
    return {
      id: user.id, email: user.email, name: user.name, locale: user.locale === 'zh' ? 'zh' : 'en', currency: asCurrency(user.currency), isAdmin: user.platformRole === 'ADMIN', isDemo: user.isDemo, org,
      unread: { messages: [...unread.values()].reduce((a, b) => a + b, 0), notifications }, cartCount,
    };
  }

  async updateMe(actor: Actor, input: z.output<typeof updateMeSchema>) {
    const { companyName, ...user } = input;
    // Demo identities are shared, so their names stay fixed.
    if (actor.isDemo && (companyName || user.name)) throw new AppError('FORBIDDEN', 'Demo accounts keep their names');
    await this.prisma.user.update({ where: { id: actor.userId }, data: user });
    if (companyName && actor.org) {
      if (actor.org.role === 'AGENT') throw new AppError('FORBIDDEN', 'Your role cannot do this');
      const orgId = actor.org.id;
      await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "orgId" FROM "SupplierProfile" WHERE "orgId" = ${orgId} FOR UPDATE`;
        const org = await tx.organization.findUniqueOrThrow({ where: { id: orgId } });
        // A supplier keeps a name per language. A buyer has one name, so an old one in the other language must not linger.
        const names = { ...(org.type === 'SUPPLIER' ? text(org.names) : {}), [actor.locale]: companyName };
        if (org.name === companyName && text(org.names)[actor.locale] === companyName) return;
        await tx.organization.update({ where: { id: orgId }, data: { name: companyName, names } });
        // The badge was given to a name that was checked. A new name has to be checked again.
        const r = await tx.supplierProfile.updateMany({ where: { orgId, status: 'VERIFIED' }, data: { status: 'PENDING', statusNote: null, verifiedAt: null } });
        if (r.count) await this.audit.write(actor.userId, 'supplier.renamed', orgId, { from: text(org.names), to: names }, tx);
      });
    }
    return this.me(actor.userId, actor.org?.id ?? null);
  }

  async changePassword(actor: Actor, current: string, next: string) {
    await this.redis.limit('password', actor.userId, 10, 900);
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: actor.userId } });
    if (!user.passwordHash || !(await verify(user.passwordHash, current).catch(() => false))) throw new AppError('BAD_CREDENTIALS', 'Current password is wrong', { current: 'Not right' });
    const passwordHash = await hashPassword(next);
    // Changing the password signs out every other device.
    await this.prisma.$transaction([this.prisma.user.update({ where: { id: user.id }, data: { passwordHash } }), this.prisma.session.deleteMany({ where: { userId: user.id, id: { not: actor.sessionId } } })]);
    this.realtime.disconnectUser(user.id);
    await this.audit.write(user.id, 'account.password');
    return { ok: true };
  }

  async previewInvite(token: string): Promise<InvitePreview> {
    const invite = await this.prisma.invite.findUnique({ where: { tokenHash: sha256(token) }, include: { org: true } });
    if (!invite || invite.acceptedAt || invite.expiresAt < new Date() || !(await this.makerMayInvite(this.prisma, invite))) throw new AppError('INVITE_INVALID');
    return { orgName: invite.org.name, orgType: invite.org.type, role: invite.role };
  }
}
