import { Injectable } from '@nestjs/common';
import { convertMinor, CURRENCIES, LOCALES, REFERENCE_RATES, type ProductSearchResult, type productQuerySchema } from '@zelo/shared';
import type { z } from 'zod';
import { PrismaService } from '../core/prisma.js';
import { Prisma } from '../generated/prisma/client.js';
import { CategoryService } from './categories.service.js';
import { ProductService } from './products.service.js';
import { cleanQuery, has, matches, matchesAll, parseSearch, type Fields } from './text-match.js';

type Query = z.output<typeof productQuerySchema>;
interface Row { total: number; ids: string[]; categories: Record<string, number> | null; countries: Record<string, number> | null }

const names = Prisma.join(LOCALES.map((l) => Prisma.sql`o.names->>${l}`));
/** Everything a product can be found by, lower-cased once per product and searched for every word. */
const searchText = (categories: { ids: string[]; words: string[] }) => Prisma.sql`
  JOIN unnest(${categories.ids}::text[], ${categories.words}::text[]) AS c(id, words) ON c.id = p."categoryId"
  CROSS JOIN LATERAL (
    SELECT array_agg(lower(t.title)) AS titles, lower(string_agg(t.title, E'\n')) AS title, lower(string_agg(t.description, E'\n')) AS description
    FROM "ProductTranslation" t WHERE t."productId" = p.id OFFSET 0
  ) said
  CROSS JOIN LATERAL (SELECT said.titles, said.title, concat_ws(E'\n', said.title, lower(array_to_string(p.tags, E'\n')), c.words, CASE WHEN p.customizable THEN 'custom' END) AS near OFFSET 0) named
  CROSS JOIN LATERAL (
    SELECT named.titles, named.title, named.near, concat_ws(E'\n', named.near, said.description, lower(concat_ws(E'\n', p.sku, o.name, ${names})),
           lower(jsonb_path_query_array(p.specs, '$[*].value.*')::text), lower(jsonb_path_query_array(p.specs, '$[*].keyvalue() ? (@.key starts with "value_").value')::text)) AS body OFFSET 0
  ) x`;
const FIELDS: Fields = { near: Prisma.sql`x.near`, body: Prisma.sql`x.body` };
const TITLE: Fields = { near: Prisma.sql`x.title`, body: Prisma.sql`x.title` };
const NAMED: Fields = { near: Prisma.sql`x.near`, body: Prisma.sql`x.near` };

/** One comparable number per product: what this buyer would pay for one unit. */
function unitPrice(q: Query): Prisma.Sql {
  const lowest = Prisma.sql`(SELECT min(t."unitPrice") FROM "PriceTier" t WHERE t."productId" = p.id)`;
  if (q.mode === 'retail') return Prisma.sql`p."retailPrice"`;
  if (q.quantity) {
    const reached = Prisma.sql`(SELECT t."unitPrice" FROM "PriceTier" t WHERE t."productId" = p.id AND t."minQty" <= ${q.quantity}::float8 ORDER BY t."minQty" DESC LIMIT 1)`;
    const first = Prisma.sql`(SELECT t."unitPrice" FROM "PriceTier" t WHERE t."productId" = p.id ORDER BY t."minQty" LIMIT 1)`;
    return q.mode === 'wholesale' ? Prisma.sql`COALESCE(${reached}, ${first})` : Prisma.sql`COALESCE(${reached}, p."retailPrice", ${first})`;
  }
  return q.mode === 'wholesale' ? lowest : Prisma.sql`COALESCE(p."retailPrice", ${lowest})`;
}

/** The buyer's limits, converted to each product's currency. */
function priceLimits(q: Query): Prisma.Sql[] {
  const limit = (major: number, op: Prisma.Sql) => Prisma.sql`(${Prisma.join(CURRENCIES.map((c) => Prisma.sql`(p.currency = ${c} AND price.local ${op} ${convertMinor(Math.round(major * 100), q.currency, c)}::float8)`), ' OR ')})`;
  return [
    ...(q.minPrice === undefined ? [] : [limit(q.minPrice, Prisma.sql`>=`)]),
    ...(q.maxPrice === undefined ? [] : [limit(q.maxPrice, Prisma.sql`<=`)]),
  ];
}
const inDollars = Prisma.sql`price.local / CASE p.currency ${Prisma.join(CURRENCIES.map((c) => Prisma.sql`WHEN ${c} THEN ${REFERENCE_RATES[c]}::float8`), ' ')} ELSE 1 END`;

const POPULAR = Prisma.sql`"soldCount" DESC, "ratingAvg" DESC, "ratingCount" DESC, "publishedAt" DESC NULLS LAST, id`;
const ORDER: Record<Query['sort'], Prisma.Sql> = {
  relevance: Prisma.sql`rank, ${POPULAR}`,
  newest: Prisma.sql`"publishedAt" DESC NULLS LAST, id`,
  price_asc: Prisma.sql`dollars ASC NULLS LAST, id`,
  price_desc: Prisma.sql`dollars DESC NULLS LAST, id`,
  rating: Prisma.sql`"ratingAvg" DESC, "ratingCount" DESC, id`,
  moq_asc: Prisma.sql`moq, ${POPULAR}`,
};

@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService, private readonly categories: CategoryService, private readonly products: ProductService) {}

  /** One statement finds the page, the total and both facets, so the text is scanned once and the counts always agree. */
  async search(q: Query): Promise<ProductSearchResult> {
    const index = await this.categories.index();
    const phrase = cleanQuery(q.q ?? '');
    const { terms, audience } = parseSearch(phrase);
    const where = [
      Prisma.sql`p.status = 'PUBLISHED' AND o."suspendedAt" IS NULL`,
      ...(q.mode === 'retail' ? [Prisma.sql`p."retailPrice" IS NOT NULL`] : []),
      ...(q.mode === 'wholesale' ? [Prisma.sql`EXISTS (SELECT 1 FROM "PriceTier" t WHERE t."productId" = p.id)`] : []),
      ...(q.mode === 'custom' ? [Prisma.sql`p.customizable`] : []),
      ...(q.quantity ? [Prisma.sql`p.moq <= ${q.quantity}::float8`] : []),
      ...(q.maxLeadDays ? [Prisma.sql`p."leadTimeMaxDays" <= ${q.maxLeadDays}::float8`] : []),
      ...(q.readyToShip ? [Prisma.sql`p."readyToShip"`] : []),
      ...(q.supplier ? [Prisma.sql`o.slug = ${q.supplier}`] : []),
      ...(q.verified ? [Prisma.sql`s.status = 'VERIFIED'`] : []),
      ...priceLimits(q),
      ...(terms.length ? [matchesAll(FIELDS, terms)] : []),
    ];
    const rank = terms.length
      ? Prisma.sql`CASE WHEN lower(${phrase}::text) = ANY(x.titles) THEN 0 WHEN ${has(TITLE.body, phrase)} THEN 2 WHEN ${matchesAll(TITLE, terms)} THEN 4 WHEN ${matchesAll(NAMED, terms)} THEN 6 ELSE 8 END
          + ${audience ? Prisma.sql`CASE WHEN ${matches(FIELDS, audience)} THEN 0 ELSE 1 END` : Prisma.sql`0`}`
      : Prisma.sql`0`;
    const inCategory = q.category === undefined ? Prisma.sql`true` : Prisma.sql`"categoryId" = ANY(${index.idsUnder(q.category)}::text[])`;
    const inCountry = q.country === undefined ? Prisma.sql`true` : Prisma.sql`country = ${cleanQuery(q.country).toUpperCase()}`;

    // OFFSET 0 makes Postgres work the price out once per product instead of once per use.
    const [row] = await this.prisma.$queryRaw<Row[]>`
      WITH base AS MATERIALIZED (
        SELECT p.id, p."categoryId", o.country, p."publishedAt", p."ratingAvg", p."ratingCount", p."soldCount", p.moq, ${inDollars} AS dollars, ${rank} AS rank
        FROM "Product" p
        JOIN "Organization" o ON o.id = p."orgId"
        LEFT JOIN "SupplierProfile" s ON s."orgId" = p."orgId"
        CROSS JOIN LATERAL (SELECT (${unitPrice(q)})::float8 AS local OFFSET 0) price
        ${terms.length ? searchText(index.words()) : Prisma.empty}
        WHERE ${Prisma.join(where, ' AND ')}
      ), hits AS (SELECT * FROM base WHERE ${inCategory} AND ${inCountry})
      SELECT (SELECT count(*)::int FROM hits) AS total,
             ARRAY(SELECT id FROM hits ORDER BY ${ORDER[q.sort]} LIMIT ${q.pageSize} OFFSET ${(q.page - 1) * q.pageSize}) AS ids,
             (SELECT json_object_agg("categoryId", n) FROM (SELECT "categoryId", count(*)::int AS n FROM base WHERE ${inCountry} GROUP BY 1) f) AS categories,
             (SELECT json_object_agg(country, n) FROM (SELECT country, count(*)::int AS n FROM base WHERE ${inCategory} GROUP BY 1) f) AS countries`;
    const { total, ids, categories, countries } = row!;
    return {
      items: await this.products.cards(ids), total, page: q.page, pageSize: q.pageSize,
      facets: {
        categories: index.facets(new Map(Object.entries(categories ?? {}))),
        countries: Object.entries(countries ?? {}).map(([country, count]) => ({ country, count })).sort((a, b) => b.count - a.count || a.country.localeCompare(b.country)),
      },
    };
  }
}
