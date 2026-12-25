import { Injectable } from '@nestjs/common';
import { LOCALES, pickText, type LocalizedText, type ManagedStorefront, type storefrontInputSchema, type VerificationStatus } from '@zelo/shared';
import type { z } from 'zod';
import { requireRole, type OrgActor } from '../auth/session.js';
import { AuditService } from '../core/audit.js';
import { AppError } from '../core/errors.js';
import { PrismaService, type Tx } from '../core/prisma.js';
import { text } from '../core/views.js';
import { checkImages } from './upload-check.js';

const sameText = (a: LocalizedText, b: LocalizedText) => LOCALES.every((l) => (a[l] ?? '') === (b[l] ?? ''));

@Injectable()
export class ManageStorefrontService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async get(actor: OrgActor): Promise<ManagedStorefront> {
    const o = await this.prisma.organization.findUniqueOrThrow({ where: { id: actor.org.id }, include: { supplier: true } });
    const p = o.supplier!;
    return {
      slug: o.slug, status: p.status, statusNote: p.statusNote, licenseNumber: actor.org.role === 'AGENT' ? null : p.licenseNumber, names: text(o.names), city: o.city, country: o.country, tagline: text(p.tagline), about: text(p.about), shippingPolicy: text(p.shippingPolicy), returnPolicy: text(p.returnPolicy),
      foundedYear: p.foundedYear, employees: p.employees, monthlyCapacity: p.monthlyCapacity, leadTimeMinDays: p.leadTimeMinDays, leadTimeMaxDays: p.leadTimeMaxDays, minOrderQty: p.minOrderQty,
      capabilities: p.capabilities as ManagedStorefront['capabilities'], certifications: p.certifications, exportMarkets: p.exportMarkets, bannerUrl: p.bannerUrl, logoUrl: p.logoUrl, galleryUrls: p.galleryUrls, accentColor: p.accentColor, featuredProductIds: p.featuredProductIds,
    };
  }

  async update(actor: OrgActor, input: z.output<typeof storefrontInputSchema>): Promise<ManagedStorefront> {
    requireRole(actor, 'OWNER', 'MANAGER');
    const { names, city, country, ...profile } = input;
    const fields: Record<string, string> = {};
    if (!Object.values(names).some(Boolean)) fields.names = 'Enter the company name';
    if (!/^[A-Za-z]{2}$/.test(country)) fields.country = 'Choose a country';
    if (input.leadTimeMinDays !== null && input.leadTimeMaxDays !== null && input.leadTimeMinDays > input.leadTimeMaxDays) fields.leadTimeMaxDays = 'Must be at least the shortest lead time';
    const featured = [...new Set(input.featuredProductIds)];
    if (featured.length && (await this.prisma.product.count({ where: { id: { in: featured }, orgId: actor.org.id } })) !== featured.length) fields.featuredProductIds = 'Choose your own products';
    if (Object.keys(fields).length) throw new AppError('VALIDATION', 'Some fields are not valid', fields);
    const pictures = [...(input.bannerUrl ? [{ url: input.bannerUrl, field: 'bannerUrl' }] : []), ...(input.logoUrl ? [{ url: input.logoUrl, field: 'logoUrl' }] : []), ...input.galleryUrls.map((url, n) => ({ url, field: `galleryUrls.${n}` }))];
    const ai = await checkImages(this.prisma, actor.org.id, pictures, ['STOREFRONT', 'PRODUCT']);
    // These places cannot carry a label, and the banner is also what a shared link shows.
    for (const i of await this.prisma.productImage.findMany({ where: { isAi: true, url: { in: pictures.map((p) => p.url) }, product: { orgId: actor.org.id } }, select: { url: true } })) ai.add(i.url);
    for (const p of pictures) if (ai.has(p.url)) fields[p.field] = 'A picture made by AI cannot be used here';
    if (Object.keys(fields).length) throw new AppError('VALIDATION', 'Some pictures cannot be used', fields);

    await this.prisma.$transaction(async (tx) => {
      const { status } = await this.lock(tx, actor);
      const org = await tx.organization.findUniqueOrThrow({ where: { id: actor.org.id }, select: { names: true } });
      const renamed = !sameText(text(org.names), names);
      // Demo identities are shared, so their names stay fixed.
      if (renamed && actor.isDemo) throw new AppError('FORBIDDEN', 'Demo accounts keep their names');
      await tx.organization.update({ where: { id: actor.org.id }, data: { names, city, country: country.toUpperCase(), ...(renamed ? { name: pickText(names, 'en') } : {}) } });
      // The badge was given to a name that was checked. A new name has to be checked again.
      const recheck = renamed && status === 'VERIFIED';
      await tx.supplierProfile.update({ where: { orgId: actor.org.id }, data: { ...profile, featuredProductIds: featured, ...(recheck ? { status: 'PENDING', statusNote: null, verifiedAt: null } : {}) } });
      if (recheck) await this.audit.write(actor.userId, 'supplier.renamed', actor.org.id, { from: text(org.names), to: names }, tx);
    });
    return this.get(actor);
  }

  async verify(actor: OrgActor, licenseNumber: string): Promise<{ status: VerificationStatus }> {
    requireRole(actor, 'OWNER', 'MANAGER');
    if (actor.isDemo) throw new AppError('FORBIDDEN', 'Demo companies cannot ask for verification');
    return this.prisma.$transaction(async (tx) => {
      const current = await this.lock(tx, actor);
      // Sending the same number again changes nothing, unless it was rejected and is worth another look.
      if (current.licenseNumber === licenseNumber && (current.status === 'VERIFIED' || current.status === 'PENDING')) return { status: current.status };
      await tx.supplierProfile.update({ where: { orgId: actor.org.id }, data: { licenseNumber, status: 'PENDING', statusNote: null, verifiedAt: null } });
      await this.audit.write(actor.userId, 'supplier.verification', actor.org.id, { from: current.status }, tx);
      return { status: 'PENDING' };
    });
  }

  /** An administrator may be deciding at this moment; the lock keeps the two from overwriting each other. */
  private async lock(tx: Tx, actor: OrgActor) {
    const [row] = await tx.$queryRaw<{ status: VerificationStatus; licenseNumber: string | null }[]>`SELECT status::text AS status, "licenseNumber" FROM "SupplierProfile" WHERE "orgId" = ${actor.org.id} FOR UPDATE`;
    if (!row) throw new AppError('NOT_FOUND', 'Not found');
    return row;
  }
}
