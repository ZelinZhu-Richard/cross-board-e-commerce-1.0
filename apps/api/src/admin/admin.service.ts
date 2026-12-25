import { isDeepStrictEqual } from 'node:util';
import { Injectable, Logger } from '@nestjs/common';
import { pickText, type AdminProductRow, type AdminReportRow, type AdminSupplierRow, type AdminUserRow, type AuditRow, type decisionSchema, type LocalizedText, type NotificationType, type ReportTarget, type VerificationStatus } from '@zelo/shared';
import type { z } from 'zod';
import type { Actor } from '../auth/session.js';
import { cleanQuery } from '../catalog/text-match.js';
import { AuditService } from '../core/audit.js';
import { AppError, notFound } from '../core/errors.js';
import { PrismaService } from '../core/prisma.js';
import { asLocale, text, titleOf } from '../core/views.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationService } from '../notifications/notifications.js';
import { RealtimeService } from '../realtime/realtime.service.js';

const LIST_MAX = 200;
/** Prisma passes % and _ through as wildcards; people searching for "john_doe" mean the character. */
const containing = (q: string) => ({ contains: q.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' as const });
const supplierInclude = { supplier: true, _count: { select: { products: true } } } as const satisfies Prisma.OrganizationInclude;
const productInclude = { translations: { select: { locale: true, title: true } }, org: { select: { name: true } } } as const satisfies Prisma.ProductInclude;
const userInclude = { memberships: { orderBy: { createdAt: 'asc' }, take: 1, include: { org: { select: { name: true, type: true } } } } } as const satisfies Prisma.UserInclude;

const supplierRow = (o: Prisma.OrganizationGetPayload<{ include: typeof supplierInclude }>): AdminSupplierRow => ({
  orgId: o.id, slug: o.slug, name: o.name, names: text(o.names), country: o.country, status: o.supplier?.status ?? 'UNVERIFIED', licenseNumber: o.supplier?.licenseNumber ?? null,
  products: o._count.products, createdAt: o.createdAt.toISOString(), statusNote: o.supplier?.statusNote ?? null, isDemo: o.isDemo,
  suspended: o.suspendedAt && { reason: o.suspendReason ?? '', since: o.suspendedAt.toISOString() },
});
const productRow = (p: Prisma.ProductGetPayload<{ include: typeof productInclude }>): AdminProductRow => ({ id: p.id, slug: p.slug, title: titleOf(p.translations), supplierName: p.org.name, status: p.status, createdAt: p.createdAt.toISOString(), isDemo: p.isDemo });
const userRow = (u: Prisma.UserGetPayload<{ include: typeof userInclude }>): AdminUserRow => ({
  id: u.id, name: u.name, email: u.email, orgName: u.memberships[0]?.org.name ?? null, orgType: u.memberships[0]?.org.type ?? null, disabled: u.disabledAt !== null, createdAt: u.createdAt.toISOString(), isDemo: u.isDemo,
});

/**
 * Every change is a conditional update with its audit entry in the same transaction. Repeating a
 * change that already holds writes nothing, audits nothing and notifies nobody.
 */
@Injectable()
export class AdminService {
  private readonly log = new Logger('Admin');
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService, private readonly notifications: NotificationService, private readonly realtime: RealtimeService) {}

  // ---------------------------------------------------------------- suppliers

  async suppliers(status?: VerificationStatus): Promise<AdminSupplierRow[]> {
    const rows = await this.prisma.organization.findMany({ where: { type: 'SUPPLIER', supplier: status ? { status } : undefined }, include: supplierInclude, orderBy: { createdAt: 'desc' }, take: LIST_MAX });
    return rows.map(supplierRow);
  }

  async decide(actor: Actor, orgId: string, { status, note, seen }: z.output<typeof decisionSchema>): Promise<AdminSupplierRow> {
    const changed = await this.prisma.$transaction(async (tx) => {
      // Waits for a supplier who is saving at this moment, so the comparison below is with what is really stored.
      await tx.$queryRaw`SELECT "orgId" FROM "SupplierProfile" WHERE "orgId" = ${orgId} FOR UPDATE`;
      const profile = await tx.supplierProfile.findUnique({ where: { orgId }, include: { org: { select: { name: true, names: true } } } });
      if (!profile) throw notFound();
      const names = text(profile.org.names);
      if (seen.name !== profile.org.name || !isDeepStrictEqual(seen.names, names) || seen.licenseNumber !== profile.licenseNumber) throw new AppError('CONFLICT', 'The supplier changed these details');
      if (profile.status === 'UNVERIFIED') throw new AppError('CONFLICT', 'This supplier has not asked for verification');
      const r = await tx.supplierProfile.updateMany({ where: { orgId, status: { not: status } }, data: { status, statusNote: note || null, verifiedAt: status === 'VERIFIED' ? new Date() : null } });
      if (r.count) await this.audit.write(actor.userId, 'supplier.decision', orgId, { from: profile.status, to: status, note: note || null, name: profile.org.name, names, licenseNumber: profile.licenseNumber }, tx);
      return r.count > 0;
    });
    if (changed) await this.tellSupplier(orgId, 'VERIFICATION_RESULT', () => ({ status, note: note ?? '' }), '/selling/storefront');
    return supplierRow(await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId }, include: supplierInclude }));
  }

  /**
   * Closes a company for new business: its shop and products disappear for buyers, carts and new chats refuse it, and offers can no longer
   * be accepted or paid. Orders and chats it already has stay open to both sides. Everything comes back as it was when it is lifted.
   */
  async suspend(actor: Actor, orgId: string, { suspended, reason }: { suspended: boolean; reason?: string }): Promise<AdminSupplierRow> {
    const changed = await this.prisma.$transaction(async (tx) => {
      const r = await tx.organization.updateMany({ where: { id: orgId, type: 'SUPPLIER', suspendedAt: suspended ? null : { not: null } }, data: { suspendedAt: suspended ? new Date() : null, suspendReason: suspended ? reason : null } });
      if (r.count) await this.audit.write(actor.userId, suspended ? 'supplier.suspend' : 'supplier.reopen', orgId, { reason: reason || null }, tx);
      return r.count > 0;
    });
    const row = await this.prisma.organization.findFirst({ where: { id: orgId, type: 'SUPPLIER' }, include: supplierInclude });
    if (!row) throw notFound();
    if (changed) await this.tellSupplier(orgId, suspended ? 'COMPANY_SUSPENDED' : 'COMPANY_REOPENED', (): Record<string, string> => (suspended ? { reason: reason ?? '' } : {}), '/selling/storefront');
    return supplierRow(row);
  }

  /** One notice per person, so text we hold in two languages reaches each in their own. */
  private async tellSupplier(orgId: string, type: NotificationType, params: (locale: 'en' | 'zh') => Record<string, string>, href: string) {
    try {
      const members = await this.prisma.membership.findMany({ where: { orgId }, select: { userId: true, user: { select: { locale: true } } } });
      await Promise.all(members.map((m) => this.notifications.toUser(m.userId, type, params(asLocale(m.user.locale) ?? 'en'), href)));
    } catch (e) { this.log.warn(String(e)); }
  }

  // ---------------------------------------------------------------- products

  async products(typed = ''): Promise<AdminProductRow[]> {
    const q = cleanQuery(typed);
    const contains = containing(q);
    const where: Prisma.ProductWhereInput = q ? { OR: [{ translations: { some: { title: contains } } }, { sku: contains }, { org: { name: contains } }] } : {};
    return (await this.prisma.product.findMany({ where, include: productInclude, orderBy: { createdAt: 'desc' }, take: 100 })).map(productRow);
  }

  /** Unblocking returns a product to draft: the supplier looks it over and publishes it again. */
  async block(actor: Actor, id: string, { blocked, reason }: { blocked: boolean; reason?: string }): Promise<AdminProductRow> {
    const changed = await this.prisma.$transaction(async (tx) => {
      const before = await tx.product.findUnique({ where: { id }, select: { status: true } });
      if (!before) throw notFound();
      const r = await tx.product.updateMany({ where: { id, status: blocked ? { not: 'BLOCKED' } : 'BLOCKED' }, data: { status: blocked ? 'BLOCKED' : 'DRAFT' } });
      if (r.count) await this.audit.write(actor.userId, blocked ? 'product.block' : 'product.unblock', id, { from: before.status, reason: reason || null }, tx);
      return r.count > 0;
    });
    const row = await this.prisma.product.findUniqueOrThrow({ where: { id }, include: productInclude });
    const title: LocalizedText = titleOf(row.translations);
    if (changed && blocked) await this.tellSupplier(row.orgId, 'PRODUCT_BLOCKED', (locale) => ({ title: pickText(title, locale), reason: reason ?? '' }), '/selling/products');
    return productRow(row);
  }

  // ---------------------------------------------------------------- people

  async users(typed = ''): Promise<AdminUserRow[]> {
    const q = cleanQuery(typed);
    const contains = containing(q);
    const where: Prisma.UserWhereInput = q ? { OR: [{ name: contains }, { email: contains }, { memberships: { some: { org: { name: contains } } } }] } : {};
    return (await this.prisma.user.findMany({ where, include: userInclude, orderBy: { createdAt: 'desc' }, take: LIST_MAX })).map(userRow);
  }

  async disable(actor: Actor, id: string, disabled: boolean): Promise<AdminUserRow> {
    if (id === actor.userId) throw new AppError('FORBIDDEN', 'You cannot disable your own account');
    await this.prisma.$transaction(async (tx) => {
      if (!(await tx.user.count({ where: { id } }))) throw notFound();
      const r = await tx.user.updateMany({ where: { id, disabledAt: disabled ? null : { not: null } }, data: { disabledAt: disabled ? new Date() : null } });
      if (disabled) await tx.session.deleteMany({ where: { userId: id } });
      if (r.count) await this.audit.write(actor.userId, disabled ? 'user.disable' : 'user.enable', id, {}, tx);
    });
    // Close their open chat windows now, not when the session is next checked.
    if (disabled) this.realtime.disconnectUser(id);
    return userRow(await this.prisma.user.findUniqueOrThrow({ where: { id }, include: userInclude }));
  }

  private async names(ids: (string | null)[]): Promise<Map<string, string>> {
    const users = await this.prisma.user.findMany({ where: { id: { in: ids.filter((x): x is string => x !== null) } }, select: { id: true, name: true } });
    return new Map(users.map((u) => [u.id, u.name]));
  }

  // ---------------------------------------------------------------- reports and audit

  /** Open reports first, newest first within each half. */
  async reports(): Promise<AdminReportRow[]> {
    const rows = await this.prisma.report.findMany({ orderBy: [{ resolvedAt: { sort: 'desc', nulls: 'first' } }, { createdAt: 'desc' }], take: LIST_MAX });
    const [names, targets] = await Promise.all([this.names(rows.map((r) => r.reporterId)), this.targets(rows)]);
    return rows.map((r) => ({ id: r.id, target: targets.get(r.targetId) ?? null, reporter: names.get(r.reporterId) ?? '', targetType: r.targetType, targetId: r.targetId, reason: r.reason, detail: r.detail, resolved: r.resolvedAt !== null, createdAt: r.createdAt.toISOString() }));
  }

  /** Administrators cannot open conversations. The one message a participant chose to report is the exception. */
  private async targets(rows: { targetType: string; targetId: string }[]): Promise<Map<string, ReportTarget>> {
    const ids = (type: string) => rows.filter((r) => r.targetType === type).map((r) => r.targetId);
    const p = this.prisma;
    const product = { slug: true, status: true, orgId: true, org: { select: { suspendedAt: true } }, translations: { select: { locale: true, title: true } } } as const;
    const [products, orgs, reviews, messages] = await Promise.all([
      p.product.findMany({ where: { id: { in: ids('PRODUCT') } }, select: { id: true, ...product } }),
      p.organization.findMany({ where: { id: { in: ids('SUPPLIER') } }, select: { id: true, slug: true, name: true, names: true, suspendedAt: true } }),
      p.review.findMany({ where: { id: { in: ids('REVIEW') } }, select: { id: true, body: true, user: { select: { name: true } }, product: { select: product } } }),
      p.message.findMany({ where: { id: { in: ids('MESSAGE') } }, select: { id: true, text: true, kind: true, refId: true, senderId: true, senderOrgId: true, sender: { select: { name: true } } } }),
    ]);
    const drawn = await p.designVersion.findMany({ where: { automatic: true, id: { in: messages.flatMap((m) => (m.kind === 'DESIGN' && !m.senderId && m.refId ? [m.refId] : [])) } }, select: { id: true, instructions: true, createdById: true, design: { select: { title: true } } } });
    const causes = await this.names(drawn.map((v) => v.createdById));
    const senders = new Map((await p.organization.findMany({ where: { id: { in: messages.flatMap((m) => m.senderOrgId ?? []) } }, select: { id: true, type: true, slug: true, name: true, names: true, suspendedAt: true } })).map((o) => [o.id, o]));
    const ofProduct = (x: Omit<(typeof products)[number], 'id'>) => { const names = titleOf(x.translations); return { names, name: names.en ?? names.zh ?? '', slug: x.slug, visible: x.status === 'PUBLISHED' && !x.org.suspendedAt, orgId: x.orgId }; };
    return new Map<string, ReportTarget>([
      ...products.map((x) => [x.id, { ...ofProduct(x), person: null, text: null }] as const),
      ...orgs.map((o) => [o.id, { names: text(o.names), name: o.name, slug: o.slug, visible: !o.suspendedAt, orgId: o.id, person: null, text: null }] as const),
      ...reviews.map((r) => [r.id, { ...ofProduct(r.product), person: r.user.name, text: r.body }] as const),
      ...messages.map((m) => {
        const v = drawn.find((x) => x.id === m.refId);
        if (v) return [m.id, { names: {}, name: v.design.title, slug: null, visible: false, orgId: null, person: causes.get(v.createdById) ?? null, text: v.instructions, automatic: true }] as const;
        const o = senders.get(m.senderOrgId ?? '');
        const supplier = o?.type === 'SUPPLIER';
        return [m.id, { names: text(o?.names), name: o?.name ?? '', slug: supplier ? o.slug : null, visible: supplier && !o.suspendedAt, orgId: supplier ? o.id : null, person: m.sender?.name ?? null, text: m.text }] as const;
      }),
    ]);
  }

  async resolve(actor: Actor, id: string) {
    await this.prisma.$transaction(async (tx) => {
      const report = await tx.report.findUnique({ where: { id } });
      if (!report) throw notFound();
      const r = await tx.report.updateMany({ where: { id, resolvedAt: null }, data: { resolvedAt: new Date() } });
      if (r.count) await this.audit.write(actor.userId, 'report.resolve', id, { targetType: report.targetType, targetId: report.targetId }, tx);
    });
    return { ok: true };
  }

  async auditLog(): Promise<AuditRow[]> {
    const rows = await this.prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 200 });
    const names = await this.names(rows.map((r) => r.actorId));
    return rows.map((r) => ({ id: r.id, actor: (r.actorId && names.get(r.actorId)) || null, action: r.action, target: r.target, detail: r.detail as Record<string, unknown>, createdAt: r.createdAt.toISOString() }));
  }
}
