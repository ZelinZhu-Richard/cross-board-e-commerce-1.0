import { Controller, Delete, Get, HttpCode, Param, Patch, Post, Req, Res, UseGuards } from '@nestjs/common';
import { addressSchema, changePasswordSchema, demoLoginSchema, inviteSchema, loginSchema, registerSchema, updateMeSchema, updateTeamMemberSchema, type Address, type InviteCreated, type PendingInvite, type TeamMember } from '@zelo/shared';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { OrgGuard } from '../chat/chat.controller.js';
import { AuditService } from '../core/audit.js';
import { AppError, notFound } from '../core/errors.js';
import { secretToken, sha256, visitorAddress } from '../core/ids.js';
import { Key } from '../core/key.pipe.js';
import { PrismaService } from '../core/prisma.js';
import { ZBody } from '../core/validate.js';
import type { Prisma } from '../generated/prisma/client.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { AuthService } from './auth.service.js';
import { Me, Public, requireRole, SessionService, type Actor, type OrgActor } from './session.js';

const meta = (req: Request) => ({ ip: visitorAddress(req.ip), userAgent: req.headers['user-agent'] });

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly sessions: SessionService, private readonly realtime: RealtimeService) {}
  @Public() @Get('config') config() { return this.auth.config(); }
  @Public() @Post('register')
  register(@ZBody(registerSchema) body: z.output<typeof registerSchema>, @Req() req: Request, @Res({ passthrough: true }) res: Response) { return this.auth.register(body, res, meta(req)); }
  @Public() @Post('login') @HttpCode(200)
  login(@ZBody(loginSchema) body: z.output<typeof loginSchema>, @Req() req: Request, @Res({ passthrough: true }) res: Response) { return this.auth.login(body.email, body.password, res, meta(req)); }
  @Public() @Post('demo') @HttpCode(200)
  demo(@ZBody(demoLoginSchema) body: z.output<typeof demoLoginSchema>, @Req() req: Request, @Res({ passthrough: true }) res: Response) { return this.auth.demo(body.as, res, meta(req)); }
  @Post('logout') @HttpCode(200)
  async logout(@Me() actor: Actor, @Res({ passthrough: true }) res: Response) { await this.sessions.end(res, actor.sessionId); this.realtime.disconnectSession(actor.sessionId); return { ok: true }; }
  @Get('me') me(@Me() actor: Actor) { return this.auth.me(actor.userId, actor.org?.id ?? null); }
  @Patch('me') update(@Me() actor: Actor, @ZBody(updateMeSchema) body: z.output<typeof updateMeSchema>) { return this.auth.updateMe(actor, body); }
  @Post('password') @HttpCode(200)
  password(@Me() actor: Actor, @ZBody(changePasswordSchema) body: z.output<typeof changePasswordSchema>) { return this.auth.changePassword(actor, body.current, body.next); }
}

const memberInclude = { user: { select: { id: true, name: true, email: true } } } as const;
const memberView = (m: Prisma.MembershipGetPayload<{ include: typeof memberInclude }>): TeamMember => ({ membershipId: m.id, userId: m.userId, name: m.user.name, email: m.user.email, role: m.role, joinedAt: m.createdAt.toISOString() });

@Controller('team')
export class TeamController {
  constructor(private readonly prisma: PrismaService, private readonly auth: AuthService, private readonly audit: AuditService, private readonly realtime: RealtimeService) {}

  @Public() @Get('invites/:token')
  preview(@Param('token') token: string) { return this.auth.previewInvite(token); }

  @Get() @UseGuards(OrgGuard)
  async list(@Me() actor: OrgActor) {
    return (await this.prisma.membership.findMany({ where: { orgId: actor.org.id }, include: memberInclude, orderBy: { createdAt: 'asc' } })).map(memberView);
  }
  @Post('invites') @UseGuards(OrgGuard)
  async invite(@Me() actor: OrgActor, @ZBody(inviteSchema) body: z.output<typeof inviteSchema>): Promise<InviteCreated> {
    // Nobody can hand out a role as high as their own, except the owner.
    requireRole(actor, ...(body.role === 'MANAGER' ? (['OWNER'] as const) : (['OWNER', 'MANAGER'] as const)));
    if (actor.isDemo) throw new AppError('FORBIDDEN', 'Demo companies cannot invite people');
    const token = secretToken();
    const expiresAt = new Date(Date.now() + 7 * 86_400_000);
    await this.prisma.invite.create({ data: { orgId: actor.org.id, role: body.role, tokenHash: sha256(token), createdBy: actor.userId, expiresAt } });
    await this.audit.write(actor.userId, 'team.invite', actor.org.id, { role: body.role });
    return { token, expiresAt: expiresAt.toISOString() };
  }
  @Get('invites') @UseGuards(OrgGuard)
  async invites(@Me() actor: OrgActor): Promise<PendingInvite[]> {
    requireRole(actor, 'OWNER', 'MANAGER');
    const rows = await this.prisma.invite.findMany({ where: { orgId: actor.org.id, acceptedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' } });
    const names = new Map((await this.prisma.user.findMany({ where: { id: { in: rows.map((r) => r.createdBy) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
    return rows.map((r) => ({ id: r.id, role: r.role, createdBy: names.get(r.createdBy) ?? '', mayRevoke: actor.org.role === 'OWNER' || r.createdBy === actor.userId, expiresAt: r.expiresAt.toISOString() }));
  }
  @Delete('invites/:id') @UseGuards(OrgGuard)
  async revoke(@Me() actor: OrgActor, @Param('id', Key) id: string) {
    requireRole(actor, 'OWNER', 'MANAGER');
    const gone = await this.prisma.invite.deleteMany({ where: { id, orgId: actor.org.id, acceptedAt: null, ...(actor.org.role === 'OWNER' ? {} : { createdBy: actor.userId }) } });
    if (!gone.count) throw notFound();
    await this.audit.write(actor.userId, 'team.invite.revoke', id);
    return { ok: true };
  }

  private async target(actor: OrgActor, id: string) {
    requireRole(actor, 'OWNER');
    const m = await this.prisma.membership.findFirst({ where: { id, orgId: actor.org.id } });
    if (!m) throw notFound();
    if (m.role === 'OWNER') throw new AppError('FORBIDDEN', 'The owner cannot be changed');
    return m;
  }
  private dropInvites(orgId: string, createdBy: string) { return this.prisma.invite.deleteMany({ where: { orgId, createdBy, acceptedAt: null } }); }

  @Patch(':id') @UseGuards(OrgGuard)
  async role(@Me() actor: OrgActor, @Param('id', Key) id: string, @ZBody(updateTeamMemberSchema) body: z.output<typeof updateTeamMemberSchema>) {
    const m = await this.target(actor, id);
    if (body.role === 'AGENT') await this.dropInvites(actor.org.id, m.userId);
    await this.audit.write(actor.userId, 'team.role', id, { role: body.role });
    return memberView(await this.prisma.membership.update({ where: { id }, data: { role: body.role }, include: memberInclude }));
  }
  @Delete(':id') @UseGuards(OrgGuard)
  async remove(@Me() actor: OrgActor, @Param('id', Key) id: string) {
    const m = await this.target(actor, id);
    // Links they made would let them, or a friend, straight back in.
    await this.prisma.$transaction([this.dropInvites(actor.org.id, m.userId), this.prisma.membership.delete({ where: { id } }), this.prisma.session.deleteMany({ where: { userId: m.userId, orgId: actor.org.id } })]);
    // Close their open chat windows now, not when the session is next checked.
    this.realtime.disconnectUser(m.userId);
    await this.audit.write(actor.userId, 'team.remove', m.userId);
    return { ok: true };
  }
}

const addressView = (a: Prisma.AddressGetPayload<object>): Address => ({ id: a.id, label: a.label ?? undefined, recipient: a.recipient, phone: a.phone, line1: a.line1, line2: a.line2 ?? undefined, city: a.city, region: a.region ?? undefined, postalCode: a.postalCode, country: a.country, isDefault: a.isDefault });

@Controller('addresses')
export class AddressController {
  constructor(private readonly prisma: PrismaService) {}
  @Get()
  async list(@Me() actor: Actor) { return (await this.prisma.address.findMany({ where: { userId: actor.userId }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }] })).map(addressView); }
  private async save(userId: string, id: string | null, data: z.output<typeof addressSchema>) {
    return this.prisma.$transaction(async (tx) => {
      if (data.isDefault) await tx.address.updateMany({ where: { userId }, data: { isDefault: false } });
      if (!id) {
        if ((await tx.address.count({ where: { userId } })) >= 50) throw new AppError('VALIDATION', 'Too many addresses');
        return addressView(await tx.address.create({ data: { ...data, userId } }));
      }
      const r = await tx.address.updateMany({ where: { id, userId }, data });
      if (!r.count) throw notFound();
      return addressView(await tx.address.findUniqueOrThrow({ where: { id } }));
    });
  }
  @Post() create(@Me() actor: Actor, @ZBody(addressSchema) body: z.output<typeof addressSchema>) { return this.save(actor.userId, null, body); }
  @Patch(':id') edit(@Me() actor: Actor, @Param('id', Key) id: string, @ZBody(addressSchema) body: z.output<typeof addressSchema>) { return this.save(actor.userId, id, body); }
  @Delete(':id')
  async remove(@Me() actor: Actor, @Param('id', Key) id: string) { if (!(await this.prisma.address.deleteMany({ where: { id, userId: actor.userId } })).count) throw notFound(); return { ok: true }; }
}
