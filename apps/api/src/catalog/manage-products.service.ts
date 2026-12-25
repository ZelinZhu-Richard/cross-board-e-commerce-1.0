import { Injectable } from '@nestjs/common';
import { LOCALES, type ManagedProduct, type ManagedProductRow, type Page, type productInputSchema, type stockSchema } from '@zelo/shared';
import type { z } from 'zod';
import type { OrgActor } from '../auth/session.js';
import { AuditService } from '../core/audit.js';
import { AppError, notFound } from '../core/errors.js';
import { slugify } from '../core/ids.js';
import { isUniqueViolation, PrismaService, type Tx } from '../core/prisma.js';
import { asCurrency, asLocale, picture, text, titleOf } from '../core/views.js';
import { Prisma } from '../generated/prisma/client.js';
import { descriptionOf, detailInclude, specRows, tierRange, variantView, type DetailRow } from './catalog-views.js';
import { contains, cleanQuery } from './text-match.js';
import { checkImages } from './upload-check.js';

type Input = z.output<typeof productInputSchema>;
/** The category as a word for one of its products: tote-bags gives tote-bag. */
const oneOf = (categorySlug: string) => categorySlug.replace(/s$/, '');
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
function checkPrices({ retailPrice, samplePrice, moq, priceTiers, variants }: Input) {
  const fields: Record<string, string> = {};
  if (retailPrice === 0) fields.retailPrice = 'Must be more than zero';
  if (priceTiers.some((t) => t.minQty < moq)) fields.priceTiers = 'Wholesale prices start at the minimum order or above';
  // A sample price of zero is a gift the supplier chose. A paid sample must stay paid.
  const lowest = Math.min(...(retailPrice ? [retailPrice] : []), ...(samplePrice ? [samplePrice] : []), ...priceTiers.map((t) => t.unitPrice));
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
      include: { translations: { select: { locale: true, title: true } }, images: { orderBy: { sortOrder: 'asc' }, take: 1, select: { url: true, isAi: true } }, priceTiers: true, variants: { select: { stock: true } } },
    });
    return {
      total: found!.total, page: q.page, pageSize: PAGE,
      items: rows.map((p) => ({
        id: p.id, slug: p.slug, sku: p.sku, title: titleOf(p.translations), image: picture(p.images[0]?.url, p.images[0]?.isAi), status: p.status, currency: asCurrency(p.currency), retailPrice: p.retailPrice, tierRange: tierRange(p.priceTiers), moq: p.moq,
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
      const category = await tx.category.findUniqueOrThrow({ where: { id: input.categoryId }, select: { slug: true } });
      const p = await tx.product.create({ data: { ...this.columns(input), slug: slugify(input.title.en ?? '', oneOf(category.slug)), orgId: actor.org.id, shipFrom: org.country, isDemo: org.isDemo } });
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
      const p = await tx.product.findUniqueOrThrow({ where: { id }, select: { slug: true, publishedAt: true, category: { select: { slug: true } }, translations: true, _count: { select: { images: true } } } });
      if (status === 'PUBLISHED') requirePublishable(p._count.images, p.translations);
      const slug = status === 'PUBLISHED' && !p.publishedAt ? await this.firstAddress(tx, p) : p.slug;
      // The first publication date stays, so taking a product down and up again does not make it "new".
      await tx.product.update({ where: { id }, data: { status, slug, publishedAt: status === 'PUBLISHED' ? (p.publishedAt ?? new Date()) : p.publishedAt } });
      await this.audit.write(actor.userId, 'product.status', id, { from: current, to: status }, tx);
    });
    return this.get(actor, id);
  }

  /** Changes the stock only while it is still the figure the person saw, so a sale in between is not undone. */
  async setStock(actor: OrgActor, variantId: string, { stock, stockBefore }: z.output<typeof stockSchema>) {
    const mine = { id: variantId, product: { orgId: actor.org.id } };
    const r = await this.prisma.productVariant.updateMany({ where: { ...mine, stock: stockBefore }, data: { stock } });
    if (!r.count) {
      const now = await this.prisma.productVariant.findFirst({ where: mine, select: { stock: true } });
      if (!now) throw notFound();
      // The same request sent twice has already done its work.
      if (now.stock !== stock) throw new AppError('CONFLICT', 'The stock has changed since');
    }
    return { ok: true };
  }

  // ---------------------------------------------------------------- saving

  /** An address made before the product had an English title says only what kind of thing it is. It changes once, before anyone can have seen it. */
  private async firstAddress(tx: Tx, p: { slug: string; category: { slug: string }; translations: { locale: string; title: string }[] }): Promise<string> {
    const [, word, code] = /^(.+)-([0-9a-f]{6})$/.exec(p.slug) ?? [];
    if (!word || (word !== 'item' && !(await tx.category.count({ where: { slug: { in: [word, `${word}s`] } } })))) return p.slug;
    return slugify(p.translations.find((t) => t.locale === 'en')?.title ?? '', oneOf(p.category.slug), code);
  }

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
    for (const i of input.images) if (i.isAi) aiImages.add(i.url);
    await tx.productImage.createMany({ data: input.images.map((i, sortOrder) => ({ productId, url: i.url, alt: i.alt, credit: i.credit, isAi: aiImages.has(i.url), sortOrder })) });
    // Orders show the same picture, so they get the label too. It is never taken off again.
    const labelled = input.images.map((i) => i.url).filter((url) => aiImages.has(url));
    if (labelled.length) await tx.orderItem.updateMany({ where: { productId, imageUrl: { in: labelled }, imageIsAi: false }, data: { imageIsAi: true } });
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
      if (id) {
        // Stock the supplier did not touch stays as it is now: pieces may have been sold while the form was open. A new count is taken
        // only from someone who saw the current one, as in setStock.
        if (stock !== stockBefore && !(await tx.productVariant.updateMany({ where: { id, stock: stockBefore === undefined ? undefined : { in: [stockBefore, stock] } }, data: { stock } })).count) throw new AppError('CONFLICT', 'The stock has changed since');
        await tx.productVariant.update({ where: { id }, data: { ...v, sortOrder } });
      } else await tx.productVariant.create({ data: { ...v, stock, productId, sortOrder } });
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
