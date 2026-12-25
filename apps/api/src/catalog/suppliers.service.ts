import { Injectable, Logger } from '@nestjs/common';
import type { Capability, Page, Storefront, SupplierCard, supplierQuerySchema } from '@zelo/shared';
import type { z } from 'zod';
import type { Actor } from '../auth/session.js';
import { notFound } from '../core/errors.js';
import { openSupplier } from '../core/on-sale.js';
import { PrismaService } from '../core/prisma.js';
import { RedisService } from '../core/redis.js';
import { supplierRef, supplierRefSelect, text } from '../core/views.js';
import { Prisma } from '../generated/prisma/client.js';
import { cardInclude, productCard } from './catalog-views.js';
import { CategoryService } from './categories.service.js';
import { cleanQuery, matchesAll, parseSearch } from './text-match.js';

const RESPONSE_DAYS = 90;
const RESPONSE_MIN_SAMPLES = 3;
const RESPONSE_CACHE_SECONDS = 600;
const PREVIEWS = 4;
/** What a declared service is called when someone searches for it. */
const SERVICE_WORDS: Record<Capability, string> = {
  OEM: 'oem, contract manufacturing, makes your design, 来样加工, 代工', ODM: 'odm, own designs to rebrand, white label, 提供款式, 贴牌', SAMPLES: 'samples, sampling, 打样, 样品',
  LOGO: 'your logo, logo printing, branding, 加印标志, 印标, 印logo', PACKAGING: 'custom packaging, packing, 定制包装, 包装定制', SMALL_BATCH: 'small batches, small orders, low minimum, 小批量, 小单',
};
/** "Suppliers offering custom packaging": everyone here is a supplier offering something. */
const ABOUT_ASKING = /\b(offer(s|ing)?|provid(e|es|ing)|who|that|which|can|do|does|compan(y|ies)|makers?|find|show|me)\b|提供|可以|能够|公司|有哪些|寻找/gi;
const FEATURED = 8;

@Injectable()
export class SupplierService {
  private readonly log = new Logger('Suppliers');
  constructor(private readonly prisma: PrismaService, private readonly redis: RedisService, private readonly categories: CategoryService) {}

  /** Cards for many suppliers with a fixed number of queries. */
  async cards(orgIds: string[]): Promise<Map<string, SupplierCard>> {
    const ids = [...new Set(orgIds)];
    if (!ids.length) return new Map();
    const [orgs, stats, previews, response] = await Promise.all([
      this.prisma.organization.findMany({ where: { id: { in: ids }, ...openSupplier }, select: { ...supplierRefSelect, supplier: true } }),
      this.prisma.$queryRaw<{ orgId: string; products: number; reviews: number; stars: number; categories: string[] }[]>`
        SELECT p."orgId", count(*)::int AS products, sum(p."ratingCount")::int AS reviews, sum(p."ratingAvg" * p."ratingCount")::float8 AS stars, array_agg(DISTINCT c.slug) AS categories
        FROM "Product" p JOIN "Category" c ON c.id = p."categoryId" WHERE p.status = 'PUBLISHED' AND p."orgId" = ANY(${ids}::text[]) GROUP BY 1`,
      this.prisma.$queryRaw<{ orgId: string; url: string; isAi: boolean }[]>`
        SELECT o.id AS "orgId", i.url, i."isAi" FROM unnest(${ids}::text[]) AS o(id) CROSS JOIN LATERAL (
          SELECT first.url, first."isAi", p."soldCount", p."publishedAt" FROM "Product" p
          CROSS JOIN LATERAL (SELECT url, "isAi" FROM "ProductImage" WHERE "productId" = p.id ORDER BY "sortOrder", id LIMIT 1) first
          WHERE p."orgId" = o.id AND p.status = 'PUBLISHED' ORDER BY p."soldCount" DESC, p."publishedAt" DESC NULLS LAST, p.id LIMIT ${PREVIEWS}) i
        ORDER BY o.id, i."soldCount" DESC, i."publishedAt" DESC NULLS LAST`,
      this.responseMinutes(ids),
    ]);
    const statsOf = new Map(stats.map((s) => [s.orgId, s]));
    return new Map(orgs.map((o) => {
      const s = statsOf.get(o.id);
      const p = o.supplier;
      // Two products may share a picture. It is AI-made if either says so.
      const pictures = new Map<string, boolean>();
      for (const i of previews) if (i.orgId === o.id) pictures.set(i.url, i.isAi || pictures.get(i.url) === true);
      return [o.id, {
        ...supplierRef(o), tagline: text(p?.tagline), logoUrl: p?.logoUrl ?? null, bannerUrl: p?.bannerUrl ?? null, aiImageUrls: p?.aiImageUrls ?? [], foundedYear: p?.foundedYear ?? null,
        monthlyCapacity: p?.monthlyCapacity ?? null, capacityUnit: p?.capacityUnit ?? 'pcs', minOrderQty: p?.minOrderQty ?? null, leadTimeMinDays: p?.leadTimeMinDays ?? null, leadTimeMaxDays: p?.leadTimeMaxDays ?? null,
        capabilities: (p?.capabilities ?? []) as Capability[], categories: s?.categories ?? [], productCount: s?.products ?? 0, ratingAvg: s?.reviews ? s.stars / s.reviews : 0, ratingCount: s?.reviews ?? 0,
        responseMinutes: response.get(o.id) ?? null, previewImages: [...pictures].map(([url, isAi]) => ({ url, isAi })),
      }];
    }));
  }
  private async ordered(ids: string[]): Promise<SupplierCard[]> {
    const cards = await this.cards(ids);
    return ids.flatMap((id) => cards.get(id) ?? []);
  }

  /**
   * Median minutes from the first unanswered buyer message to the supplier's reply. Several messages
   * in a row count once, otherwise a buyer who types in short lines would distort the figure.
   */
  async responseMinutes(orgIds: string[]): Promise<Map<string, number | null>> {
    const ids = [...new Set(orgIds)];
    if (!ids.length) return new Map();
    const key = (id: string) => this.redis.key('response-minutes', id);
    const cached = await this.redis.client.mget(ids.map(key)).catch(() => ids.map(() => null));
    const result = new Map<string, number | null>(ids.flatMap((id, i) => (cached[i] == null ? [] : [[id, cached[i] === 'none' ? null : Number(cached[i])] as const])));
    const missing = ids.filter((id) => !result.has(id));
    if (!missing.length) return result;
    const rows = await this.prisma.$queryRaw<{ orgId: string; minutes: number }[]>`
      WITH said AS (
        SELECT c."supplierOrgId" AS org, m."conversationId", m.seq, m."createdAt", m."senderOrgId" = c."supplierOrgId" AS supplier,
               lag(m."senderOrgId" = c."supplierOrgId") OVER w AS before
        FROM "Message" m JOIN "Conversation" c ON c.id = m."conversationId"
        WHERE c."supplierOrgId" = ANY(${missing}::text[]) AND m."senderOrgId" IS NOT NULL AND m.kind <> 'SYSTEM' AND m."createdAt" > (now() AT TIME ZONE 'UTC') - make_interval(days => ${RESPONSE_DAYS}::int)
        WINDOW w AS (PARTITION BY m."conversationId" ORDER BY m.seq)
      ), turns AS (
        SELECT org, supplier, "createdAt", lead("createdAt") OVER (PARTITION BY "conversationId" ORDER BY seq) AS answered FROM said WHERE supplier IS DISTINCT FROM before
      )
      SELECT org AS "orgId", (percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM answered - "createdAt") / 60))::float8 AS minutes
      FROM turns WHERE NOT supplier AND answered IS NOT NULL GROUP BY org HAVING count(*) >= ${RESPONSE_MIN_SAMPLES}`;
    const found = new Map(rows.map((r) => [r.orgId, Math.max(1, Math.round(r.minutes))]));
    const save = this.redis.client.pipeline();
    for (const id of missing) {
      result.set(id, found.get(id) ?? null);
      save.set(key(id), String(found.get(id) ?? 'none'), 'EX', RESPONSE_CACHE_SECONDS);
    }
    await save.exec().catch((e: Error) => this.log.warn(e.message));
    return result;
  }

  /** Companies with something to show: a published product, or a verified profile. Verified first. */
  async search(q: z.output<typeof supplierQuerySchema>): Promise<Page<SupplierCard>> {
    const said = q.q ?? '';
    const { terms } = parseSearch(said.replace(ABOUT_ASKING, ' ').trim() || said);
    const index = await this.categories.index();
    const categoryIds = q.category === undefined ? null : index.idsUnder(q.category);
    const kinds = index.words();
    const body = Prisma.sql`lower(concat_ws(E'\n', o.name, o.names->>'en', o.names->>'zh', o.city, s.tagline->>'en', s.tagline->>'zh', s.about->>'en', s.about->>'zh',
      (SELECT string_agg(k.words, E'\n') FROM unnest(${Object.keys(SERVICE_WORDS)}::text[], ${Object.values(SERVICE_WORDS)}::text[]) AS k(id, words) WHERE k.id = ANY(s.capabilities)),
      (SELECT string_agg(DISTINCT c.words, E'\n') FROM "Product" p JOIN unnest(${kinds.ids}::text[], ${kinds.words}::text[]) AS c(id, words) ON c.id = p."categoryId" WHERE p."orgId" = o.id AND p.status = 'PUBLISHED')))`;
    const where = [
      Prisma.sql`o.type = 'SUPPLIER' AND o."suspendedAt" IS NULL AND (s.status = 'VERIFIED' OR stats.products > 0)`,
      ...(terms.length ? [matchesAll({ near: Prisma.sql`x.body`, body: Prisma.sql`x.body` }, terms)] : []),
      ...(categoryIds ? [Prisma.sql`EXISTS (SELECT 1 FROM "Product" p WHERE p."orgId" = o.id AND p.status = 'PUBLISHED' AND p."categoryId" = ANY(${categoryIds}::text[]))`] : []),
      ...(q.capability ? [Prisma.sql`${q.capability} = ANY(s.capabilities)`] : []),
      ...(q.country ? [Prisma.sql`o.country = ${cleanQuery(q.country).toUpperCase()}`] : []),
      ...(q.verified ? [Prisma.sql`s.status = 'VERIFIED'`] : []),
      ...(q.quantity ? [Prisma.sql`COALESCE(s."minOrderQty", 0) <= ${q.quantity}::float8`] : []),
    ];
    const [row] = await this.prisma.$queryRaw<{ total: number; ids: string[] }[]>`
      WITH stats AS (
        SELECT "orgId", count(*) AS products, sum("ratingCount") AS reviews, sum("ratingAvg" * "ratingCount") / NULLIF(sum("ratingCount"), 0) AS rating FROM "Product" WHERE status = 'PUBLISHED' GROUP BY 1
      ), hits AS MATERIALIZED (
        SELECT o.id, s.status = 'VERIFIED' AS verified, COALESCE(stats.rating, 0) AS rating, COALESCE(stats.reviews, 0) AS reviews, COALESCE(stats.products, 0) AS products
        FROM "Organization" o JOIN "SupplierProfile" s ON s."orgId" = o.id LEFT JOIN stats ON stats."orgId" = o.id
        ${terms.length ? Prisma.sql`CROSS JOIN LATERAL (SELECT ${body} AS body OFFSET 0) x` : Prisma.empty} WHERE ${Prisma.join(where, ' AND ')}
      )
      SELECT (SELECT count(*)::int FROM hits) AS total,
             ARRAY(SELECT id FROM hits ORDER BY verified DESC, rating DESC, reviews DESC, products DESC, id LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}) AS ids`;
    return { items: await this.ordered(row!.ids), total: row!.total, page: q.page, pageSize: q.pageSize };
  }

  async saved(userId: string): Promise<SupplierCard[]> {
    const rows = await this.prisma.savedSupplier.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 200, select: { orgId: true } });
    return this.ordered(rows.map((r) => r.orgId));
  }

  async storefront(actor: Actor | null, slug: string): Promise<Storefront> {
    const o = await this.prisma.organization.findFirst({ where: { slug, ...openSupplier }, select: { id: true, isDemo: true, supplier: true } });
    if (!o?.supplier) throw notFound();
    const p = o.supplier;
    const chosen = p.featuredProductIds;
    const [cards, saved, products] = await Promise.all([
      this.cards([o.id]),
      actor ? this.prisma.savedSupplier.count({ where: { userId: actor.userId, orgId: o.id } }) : 0,
      this.prisma.product.findMany({ where: { orgId: o.id, status: 'PUBLISHED', ...(chosen.length ? { id: { in: chosen } } : {}) }, include: cardInclude, orderBy: [{ soldCount: 'desc' }, { ratingAvg: 'desc' }, { publishedAt: 'desc' }, { id: 'asc' }], take: FEATURED }),
    ]);
    // Without a choice by the supplier the best sellers stand in; a choice keeps the supplier's order.
    if (chosen.length) products.sort((a, b) => chosen.indexOf(a.id) - chosen.indexOf(b.id));
    return {
      ...cards.get(o.id)!, about: text(p.about), shippingPolicy: text(p.shippingPolicy), returnPolicy: text(p.returnPolicy), employees: p.employees, certifications: p.certifications,
      exportMarkets: p.exportMarkets, galleryUrls: p.galleryUrls, accentColor: p.accentColor, featured: products.map(productCard), saved: saved > 0, isDemo: o.isDemo,
    };
  }
}
