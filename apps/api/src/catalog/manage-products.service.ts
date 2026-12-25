import { Injectable } from '@nestjs/common';
import { LOCALES, type ManagedProduct, type ManagedProductRow, type Page, type productInputSchema } from '@zelo/shared';
import type { z } from 'zod';
import type { OrgActor } from '../auth/session.js';
import { AuditService } from '../core/audit.js';
import { AppError, notFound } from '../core/errors.js';
import { slugify } from '../core/ids.js';
import { isUniqueViolation, PrismaService, type Tx } from '../core/prisma.js';
import { asCurrency, asLocale, text, titleOf } from '../core/views.js';
import { Prisma } from '../generated/prisma/client.js';
import { descriptionOf, detailInclude, specRows, tierRange, variantView, type DetailRow } from './catalog-views.js';
import { contains, cleanQuery } from './text-match.js';
import { checkImages } from './upload-check.js';

type Input = z.output<typeof productInputSchema>;
type Status = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED' | 'BLOCKED';
const PAGE = 20;

const managedView = (p: DetailRow): Omit<ManagedProduct, 'blockReason'> => ({
  id: p.id, slug: p.slug, status: p.status, updatedAt: p.updatedAt.toISOString(), categoryId: p.categoryId, sku: p.sku, title: Object.fromEntries(Object.entries(titleOf(p.translations)).filter(([, v]) => v)), description: descriptionOf(p.translations),
  aiTranslated: p.translations.flatMap((t) => (t.source === 'AI' ? (asLocale(t.locale) ?? []) : [])), currency: asCurrency(p.currency), retailPrice: p.retailPrice, samplePrice: p.samplePrice, moq: p.moq,
  priceTiers: p.priceTiers.map((t) => ({ minQty: t.minQty, unitPrice: t.unitPrice })), leadTimeMinDays: p.leadTimeMinDays, leadTimeMaxDays: p.leadTimeMaxDays, readyToShip: p.readyToShip, customizable: p.customizable,
  weightGrams: p.weightGrams, retailShipping: p.retailShipping, specs: specRows(p.specs), tags: p.tags, images: p.images.map((i) => ({ url: i.url, alt: text(i.alt), isAi: i.isAi, credit: i.credit })), variants: p.variants.map((v) => ({ ...variantView(v), stockBefore: v.stock })),
});

/** What a product still needs before buyers may see it. */
function requirePublishable(images: number, texts: { title: string; description: string }[]) {
  const fields: Record<string, string> = {};
  if (!images) fields.images = 'Add at least one picture';
  if (!texts.some((t) => t.title)) fields.title = 'Add a title';
  if (!texts.some((t) => t.title && t.description)) fields.description = 'Add a description';
  if (Object.keys(fields).length) throw new AppError('VALIDATION', 'The product is not ready to publish', fields);
}

/** A negative extra must not make goods free at any price they are sold at, and no wholesale price may undercut the minimum order. */
function checkPrices({ retailPrice, moq, priceTiers, variants }: Input) {
  const fields: Record<string, string> = {};
  if (retailPrice === 0) fields.retailPrice = 'Must be more than zero';
  if (priceTiers.some((t) => t.minQty < moq)) fields.priceTiers = 'Wholesale prices start at the minimum order or above';
  const lowest = Math.min(...(retailPrice ? [retailPrice] : []), ...priceTiers.map((t) => t.unitPrice));
  variants.forEach((v, i) => { if (lowest + v.priceDelta < 1) fields[`variants.${i}.priceDelta`] = 'Makes the price zero or less'; });
  if (Object.keys(fields).length) throw new AppError('VALIDATION', 'Some fields are not valid', fields);
}

@Injectable()
export class ManageProductService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async list(actor: OrgActor, q: { status?: Status; q?: string; page: number }): Promise<Page<ManagedProductRow>> {
    const words = cleanQuery(q.q ?? '');
    const where = Prisma.join([
      Prisma.sql`p."orgId" = ${actor.org.id}`,
      ...(q.status ? [Prisma.sql`p.status = ${q.status}::"ProductStatus"`] : []),
      ...(words ? [Prisma.sql`(${contains(Prisma.sql`lower(p.sku)`, words)} OR EXISTS (SELECT 1 FROM "ProductTranslation" t WHERE t."productId" = p.id AND ${contains(Prisma.sql`lower(t.title)`, words)}))`] : []),
    ], ' AND ');
    const [found] = await this.prisma.$queryRaw<{ total: number; ids: string[] }[]>`
      SELECT (SELECT count(*)::int FROM "Product" p WHERE ${where}) AS total, ARRAY(SELECT p.id FROM "Product" p WHERE ${where} ORDER BY p."updatedAt" DESC, p.id LIMIT ${PAGE} OFFSET ${(q.page - 1) * PAGE}) AS ids`;
    const rows = await this.prisma.product.findMany({
      where: { id: { in: found!.ids } }, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      include: { translations: { select: { locale: true, title: true } }, images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { url: true } }, priceTiers: true, variants: { select: { stock: true } } },
    });
    return {
      total: found!.total, page: q.page, pageSize: PAGE,
      items: rows.map((p) => ({
        id: p.id, slug: p.slug, sku: p.sku, title: titleOf(p.translations), imageUrl: p.images[0]?.url ?? null, status: p.status, currency: asCurrency(p.currency), retailPrice: p.retailPrice, tierRange: tierRange(p.priceTiers), moq: p.moq,
        stock: p.variants.reduce((n, v) => n + v.stock, 0), soldCount: p.soldCount, updatedAt: p.updatedAt.toISOString(),
      })),
    };
  }

  async get(actor: OrgActor, id: string): Promise<ManagedProduct> {
    const p = await this.prisma.product.findFirst({ where: { id, orgId: actor.org.id }, include: detailInclude });
    if (!p) throw notFound();
    // The audit log holds the reason of every block; the latest one is the one in force.
    const block = p.status === 'BLOCKED' ? await this.prisma.auditLog.findFirst({ where: { action: 'product.block', target: id }, orderBy: { createdAt: 'desc' }, select: { detail: true } }) : null;
    return { ...managedView(p), blockReason: (block?.detail as { reason?: string | null } | undefined)?.reason ?? null };
  }

  async create(actor: OrgActor, input: Input): Promise<ManagedProduct> {
    if (input.variants.some((v) => v.id)) throw new AppError('VALIDATION', 'Some fields are not valid', { variants: 'A new product cannot use existing variants' });
    const aiImages = await this.check(actor, input);
    const id = await this.namingSku(actor, input.sku, null, () => this.prisma.$transaction(async (tx) => {
      const org = await tx.organization.findUniqueOrThrow({ where: { id: actor.org.id }, select: { country: true, isDemo: true } });
      const p = await tx.product.create({ data: { ...this.columns(input), slug: slugify(input.title.en ?? ''), orgId: actor.org.id, shipFrom: org.country, isDemo: org.isDemo } });
      await this.saveParts(tx, p.id, input, aiImages);
      return p.id;
    }));
    return this.get(actor, id);
  }

  async update(actor: OrgActor, id: string, input: Input): Promise<ManagedProduct> {
    // Whether the product exists for this company comes first, so nothing else can hint at it.
    if (!(await this.prisma.product.count({ where: { id, orgId: actor.org.id } }))) throw notFound();
    const aiImages = await this.check(actor, input);
    await this.namingSku(actor, input.sku, id, () => this.prisma.$transaction(async (tx) => {
      const status = await this.lock(tx, actor, id);
      if (status === 'PUBLISHED') requirePublishable(input.images.length, LOCALES.map((l) => ({ title: input.title[l] ?? '', description: input.description[l] ?? '' })));
      for (const i of await tx.productImage.findMany({ where: { productId: id, isAi: true }, select: { url: true } })) aiImages.add(i.url);
      await tx.product.update({ where: { id }, data: this.columns(input) });
      await this.saveParts(tx, id, input, aiImages);
    }));
    return this.get(actor, id);
  }

  async setStatus(actor: OrgActor, id: string, status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'): Promise<ManagedProduct> {
    await this.prisma.$transaction(async (tx) => {
      const current = await this.lock(tx, actor, id);
      // Any change would lift the block: a blocked product turned into a draft could be published again.
      if (current === 'BLOCKED') throw new AppError('FORBIDDEN', 'An administrator took this product down');
      if (current === status) return;
      const p = await tx.product.findUniqueOrThrow({ where: { id }, select: { publishedAt: true, translations: true, _count: { select: { images: true } } } });
      if (status === 'PUBLISHED') requirePublishable(p._count.images, p.translations);
      // The first publication date stays, so taking a product down and up again does not make it "new".
      await tx.product.update({ where: { id }, data: { status, publishedAt: status === 'PUBLISHED' ? (p.publishedAt ?? new Date()) : p.publishedAt } });
      await this.audit.write(actor.userId, 'product.status', id, { from: current, to: status }, tx);
    });
    return this.get(actor, id);
  }

  async setStock(actor: OrgActor, variantId: string, stock: number) {
    const r = await this.prisma.productVariant.updateMany({ where: { id: variantId, product: { orgId: actor.org.id } }, data: { stock } });
    if (!r.count) throw notFound();
    return { ok: true };
  }

  // ---------------------------------------------------------------- saving

  /** One writer at a time per product, and an administrator's block cannot slip in between check and change. */
  private async lock(tx: Tx, actor: OrgActor, id: string): Promise<Status> {
    const [row] = await tx.$queryRaw<{ status: Status }[]>`SELECT status::text AS status FROM "Product" WHERE id = ${id} AND "orgId" = ${actor.org.id} FOR UPDATE`;
    if (!row) throw notFound();
    return row.status;
  }

  private async check(actor: OrgActor, input: Input): Promise<Set<string>> {
    checkPrices(input);
    if (!(await this.prisma.category.count({ where: { id: input.categoryId } }))) throw new AppError('VALIDATION', 'Some fields are not valid', { categoryId: 'Choose a category' });
    return checkImages(this.prisma, actor.org.id, input.images.map((i, n) => ({ url: i.url, field: `images.${n}.url` })), ['PRODUCT']);
  }

  private columns(i: Input) {
    return {
      categoryId: i.categoryId, sku: i.sku, currency: i.currency, retailPrice: i.retailPrice, samplePrice: i.samplePrice, moq: i.moq, leadTimeMinDays: i.leadTimeMinDays, leadTimeMaxDays: i.leadTimeMaxDays,
      readyToShip: i.readyToShip, customizable: i.customizable, weightGrams: i.weightGrams, retailShipping: i.retailShipping, specs: i.specs, tags: [...new Set(i.tags)],
    };
  }

  private async saveParts(tx: Tx, productId: string, input: Input, aiImages: Set<string>) {
    const texts = LOCALES.map((locale) => ({ locale, title: input.title[locale] ?? '', description: input.description[locale] ?? '', source: input.aiTranslated.includes(locale) ? ('AI' as const) : ('HUMAN' as const) })).filter((t) => t.title || t.description);
    await tx.productTranslation.deleteMany({ where: { productId, locale: { notIn: texts.map((t) => t.locale) } } });
    for (const t of texts) await tx.productTranslation.upsert({ where: { productId_locale: { productId, locale: t.locale } }, create: { productId, ...t }, update: t });

    await tx.priceTier.deleteMany({ where: { productId, minQty: { notIn: input.priceTiers.map((t) => t.minQty) } } });
    for (const t of input.priceTiers) await tx.priceTier.upsert({ where: { productId_minQty: { productId, minQty: t.minQty } }, create: { productId, ...t }, update: { unitPrice: t.unitPrice } });

    await tx.productImage.deleteMany({ where: { productId } });
    // Once a picture is known to be AI-made, leaving the flag out does not remove its label.
    await tx.productImage.createMany({ data: input.images.map((i, sortOrder) => ({ productId, url: i.url, alt: i.alt, credit: i.credit, isAi: i.isAi || aiImages.has(i.url), sortOrder })) });
    await this.saveVariants(tx, productId, input.variants);
  }

  /** Variants keep their ids, because carts and orders point at them. Orders keep their own copy of what was bought. */
  private async saveVariants(tx: Tx, productId: string, variants: Input['variants']) {
    const existing = new Map((await tx.productVariant.findMany({ where: { productId }, select: { id: true, sku: true } })).map((v) => [v.id, v.sku]));
    const kept = variants.flatMap((v) => (v.id ? [v.id] : []));
    if (new Set(kept).size !== kept.length || kept.some((id) => !existing.has(id))) throw new AppError('VALIDATION', 'Some fields are not valid', { variants: 'A variant does not belong to this product' });
    await tx.productVariant.deleteMany({ where: { productId, id: { notIn: kept } } });
    // Two variants may swap codes, so changed ones step aside first.
    if (variants.some((v) => v.id && existing.get(v.id) !== v.sku)) await tx.$executeRaw`UPDATE "ProductVariant" SET sku = 'moving ' || id WHERE "productId" = ${productId}`;
    for (const [sortOrder, { id, stockBefore, stock, ...v }] of variants.entries()) {
      // Stock the supplier did not touch stays as it is now: pieces may have been sold while the form was open.
      if (id) await tx.productVariant.update({ where: { id }, data: { ...v, sortOrder, ...(stock === stockBefore ? {} : { stock }) } });
      else await tx.productVariant.create({ data: { ...v, stock, productId, sortOrder } });
    }
  }

  /** The database decides who gets a product code; this turns its refusal into a message on the field. */
  private async namingSku<T>(actor: OrgActor, sku: string, self: string | null, save: () => Promise<T>): Promise<T> {
    try { return await save(); } catch (e) {
      if (isUniqueViolation(e) && (await this.prisma.product.count({ where: { orgId: actor.org.id, sku, ...(self ? { id: { not: self } } : {}) } }))) {
        throw new AppError('VALIDATION', 'Some fields are not valid', { sku: 'Another product already uses this code' });
      }
      throw e;
    }
  }
}
