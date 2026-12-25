import { Injectable, Logger } from '@nestjs/common';
import type { ProductCard, ProductDetail } from '@zelo/shared';
import type { Actor } from '../auth/session.js';
import { notFound } from '../core/errors.js';
import { PrismaService } from '../core/prisma.js';
import { asLocale, text } from '../core/views.js';
import type { Prisma } from '../generated/prisma/client.js';
import { allImages, cardInclude, descriptionOf, detailInclude, productCard, specRows, variantView, type DetailRow } from './catalog-views.js';
import { CategoryService } from './categories.service.js';
import { SupplierService } from './suppliers.service.js';

const RECENT_KEPT = 50;
const SIMILAR = 12;

@Injectable()
export class ProductService {
  private readonly log = new Logger('Catalog');
  constructor(private readonly prisma: PrismaService, private readonly categories: CategoryService, private readonly suppliers: SupplierService) {}

  /** Cards in the order asked for. Products taken down since the ids were read are left out. */
  async cards(ids: string[]): Promise<ProductCard[]> {
    if (!ids.length) return [];
    const rows = await this.prisma.product.findMany({ where: { id: { in: ids }, status: 'PUBLISHED' }, include: cardInclude });
    const byId = new Map(rows.map((r) => [r.id, productCard(r)]));
    return ids.flatMap((id) => byId.get(id) ?? []);
  }
  async list(where: Prisma.ProductWhereInput, orderBy: Prisma.ProductOrderByWithRelationInput[], take: number): Promise<ProductCard[]> {
    return (await this.prisma.product.findMany({ where: { ...where, status: 'PUBLISHED' }, orderBy: [...orderBy, { id: 'asc' }], take, include: cardInclude })).map(productCard);
  }

  async detail(actor: Actor | null, slug: string): Promise<ProductDetail> {
    const row = await this.prisma.product.findFirst({ where: { slug, status: 'PUBLISHED' }, include: detailInclude });
    if (!row) throw notFound();
    const [view] = await this.details(actor, [row]);
    // A failed history write must never hide the product.
    if (actor) await this.recordView(actor.userId, row.id).catch((e: Error) => this.log.warn(e.message));
    return view!;
  }
  async compare(actor: Actor | null, ids: string[]): Promise<ProductDetail[]> {
    const rows = await this.prisma.product.findMany({ where: { id: { in: ids }, status: 'PUBLISHED' }, include: detailInclude });
    const views = await this.details(actor, rows);
    return ids.flatMap((id) => views.find((v) => v.id === id) ?? []);
  }

  private async details(actor: Actor | null, rows: DetailRow[]): Promise<ProductDetail[]> {
    const [index, suppliers, saved] = await Promise.all([
      this.categories.index(), this.suppliers.cards(rows.map((r) => r.orgId)),
      actor ? this.prisma.savedProduct.findMany({ where: { userId: actor.userId, productId: { in: rows.map((r) => r.id) } }, select: { productId: true } }) : [],
    ]);
    const mine = new Set(saved.map((s) => s.productId));
    return rows.map((p) => ({
      ...productCard(p), description: descriptionOf(p.translations), aiTranslated: p.translations.flatMap((t) => (t.source === 'AI' ? (asLocale(t.locale) ?? []) : [])),
      images: allImages(p.images), variants: p.variants.map(variantView), priceTiers: p.priceTiers.map((t) => ({ minQty: t.minQty, unitPrice: t.unitPrice })), samplePrice: p.samplePrice,
      leadTimeMinDays: p.leadTimeMinDays, weightGrams: p.weightGrams, retailShipping: p.retailShipping, specs: specRows(p.specs), tags: p.tags,
      categoryPath: index.path(p.categoryId).map((c) => ({ slug: c.slug, names: text(c.names) })), saved: mine.has(p.id), supplierCard: suppliers.get(p.orgId)!, isDemo: p.isDemo,
    }));
  }

  private async recordView(userId: string, productId: string) {
    const viewedAt = new Date();
    await this.prisma.recentView.upsert({ where: { userId_productId: { userId, productId } }, create: { userId, productId, viewedAt }, update: { viewedAt } });
    await this.prisma.$executeRaw`
      DELETE FROM "RecentView" WHERE "userId" = ${userId} AND "productId" IN (
        SELECT "productId" FROM "RecentView" WHERE "userId" = ${userId} ORDER BY "viewedAt" DESC, "productId" OFFSET ${RECENT_KEPT})`;
  }
  async recent(userId: string, take = RECENT_KEPT): Promise<ProductCard[]> {
    const rows = await this.prisma.recentView.findMany({ where: { userId, product: { status: 'PUBLISHED' } }, orderBy: { viewedAt: 'desc' }, take, select: { productId: true } });
    return this.cards(rows.map((r) => r.productId));
  }

  /** Same category first, then its neighbours under the same parent; more shared tags rank higher. */
  async similar(slug: string): Promise<ProductCard[]> {
    const p = await this.prisma.product.findFirst({ where: { slug, status: 'PUBLISHED' }, select: { id: true, categoryId: true, tags: true } });
    if (!p) throw notFound();
    const index = await this.categories.index();
    const family = index.idsUnder(index.path(p.categoryId).at(-2)?.slug ?? index.path(p.categoryId)[0]!.slug);
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM "Product" WHERE status = 'PUBLISHED' AND id <> ${p.id} AND "categoryId" = ANY(${family}::text[])
      ORDER BY ("categoryId" = ${p.categoryId}) DESC, cardinality(ARRAY(SELECT unnest(tags) INTERSECT SELECT unnest(${p.tags}::text[]))) DESC, "ratingAvg" DESC, "soldCount" DESC, id
      LIMIT ${SIMILAR}`;
    return this.cards(rows.map((r) => r.id));
  }
}
