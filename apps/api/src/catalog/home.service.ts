import { Injectable } from '@nestjs/common';
import type { HomeFeed, ProductCard } from '@zelo/shared';
import type { Actor } from '../auth/session.js';
import { P_ON_SALE } from '../core/on-sale.js';
import { PrismaService } from '../core/prisma.js';
import { CategoryService } from './categories.service.js';
import { ProductService } from './products.service.js';
import { SupplierService } from './suppliers.service.js';

const ROW = 12;

/** Every row is chosen by plain rules over real data. There are no paid placements. */
@Injectable()
export class HomeService {
  constructor(private readonly prisma: PrismaService, private readonly categories: CategoryService, private readonly products: ProductService, private readonly suppliers: SupplierService) {}

  async feed(actor: Actor | null): Promise<HomeFeed> {
    const best = [{ ratingAvg: 'desc' }, { ratingCount: 'desc' }, { publishedAt: 'desc' }] as const;
    const [categories, newest, readyToShip, customizable, bulk, suppliers, recent, recommended] = await Promise.all([
      this.categories.tree(),
      this.products.list({}, [{ publishedAt: { sort: 'desc', nulls: 'last' } }], ROW),
      this.products.list({ readyToShip: true, variants: { some: { stock: { gt: 0 } } } }, [...best], ROW),
      this.products.list({ customizable: true }, [...best], ROW),
      this.bulk(),
      this.suppliers.search({ page: 1, pageSize: ROW }).then((r) => r.items),
      actor ? this.products.recent(actor.userId, ROW) : [],
      this.recommended(actor?.userId ?? null),
    ]);
    return { categories, newest, readyToShip, customizable, bulk, suppliers, recent, recommended };
  }

  /** Largest drop from the first tier to the deepest one. */
  private async bulk(): Promise<ProductCard[]> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT p.id FROM "Product" p JOIN (SELECT "productId", 1 - min("unitPrice")::float8 / max("unitPrice") AS off FROM "PriceTier" GROUP BY 1) t ON t."productId" = p.id
      WHERE ${P_ON_SALE} AND t.off > 0 ORDER BY t.off DESC, p."soldCount" DESC, p.id LIMIT ${ROW}`;
    return this.products.cards(rows.map((r) => r.id));
  }

  /** Unseen products from the categories this person looked at or saved, then the best rated of the rest. */
  private async recommended(userId: string | null): Promise<ProductCard[]> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      WITH seen AS (SELECT "productId" AS id FROM "RecentView" WHERE "userId" = ${userId}::text UNION SELECT "productId" FROM "SavedProduct" WHERE "userId" = ${userId}::text),
           liked AS (SELECT DISTINCT p."categoryId" AS id FROM "Product" p JOIN seen ON seen.id = p.id)
      SELECT p.id FROM "Product" p WHERE ${P_ON_SALE} AND NOT EXISTS (SELECT 1 FROM seen WHERE seen.id = p.id)
      ORDER BY EXISTS (SELECT 1 FROM liked WHERE liked.id = p."categoryId") DESC, p."ratingAvg" DESC, p."ratingCount" DESC, p."publishedAt" DESC NULLS LAST, p.id LIMIT ${ROW}`;
    return this.products.cards(rows.map((r) => r.id));
  }
}
