import { Injectable, Logger } from '@nestjs/common';
import { detectLocale, LOCALES, type Locale, type Page, type ReviewView, type reviewSchema } from '@zelo/shared';
import type { z } from 'zod';
import { TranslationService } from '../ai/translation.service.js';
import type { OrgActor } from '../auth/session.js';
import { AppError, notFound } from '../core/errors.js';
import { onSale } from '../core/on-sale.js';
import { PrismaService } from '../core/prisma.js';
import { RedisService } from '../core/redis.js';
import { asLocale, text } from '../core/views.js';
import type { Prisma } from '../generated/prisma/client.js';
import { RealtimeService } from '../realtime/realtime.service.js';

const PAGE = 10;
const include = { user: { select: { name: true } } } as const satisfies Prisma.ReviewInclude;

/** Reviews are public, so nobody's full name is: "Maria L.", 张**, and L*** for someone who gave one name only. */
export function publicName(name: string): string {
  const han = /\p{Script=Han}/u.exec(name)?.[0];
  if (han) return `${han}**`;
  const parts = name.trim().split(/\s+/);
  const initial = [...parts.at(-1)!][0]?.toUpperCase() ?? '';
  return parts.length > 1 ? `${parts[0]} ${initial}.` : `${initial}***`;
}
const reviewView = (r: Prisma.ReviewGetPayload<{ include: typeof include }>): ReviewView => ({
  id: r.id, author: publicName(r.user.name), rating: r.rating, body: r.body, locale: asLocale(r.locale) ?? 'en', translations: text(r.bodyTranslations), createdAt: r.createdAt.toISOString(),
});

@Injectable()
export class ReviewService {
  private readonly log = new Logger('Reviews');
  constructor(private readonly prisma: PrismaService, private readonly redis: RedisService, private readonly translation: TranslationService, private readonly realtime: RealtimeService) {}

  async page(slug: string, page: number): Promise<Page<ReviewView>> {
    const product = await this.prisma.product.findFirst({ where: { slug, ...onSale }, select: { id: true } });
    if (!product) throw notFound();
    const where = { productId: product.id };
    const [rows, total] = await Promise.all([
      this.prisma.review.findMany({ where, include, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * PAGE, take: PAGE }),
      this.prisma.review.count({ where }),
    ]);
    return { items: rows.map(reviewView), total, page, pageSize: PAGE };
  }

  async create(actor: OrgActor, productId: string, input: z.output<typeof reviewSchema>): Promise<ReviewView> {
    await this.redis.limit('review', actor.userId, 30, 3600);
    const locale = detectLocale(input.body) ?? actor.locale;
    const row = await this.prisma.$transaction(async (tx) => {
      // The product row is the lock: two reviews at once cannot both pass the check or lose a rating.
      const locked = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Product" WHERE id = ${productId} FOR UPDATE`;
      if (!locked.length) throw notFound();
      const order = await tx.order.findFirst({ where: { id: input.orderId, buyerOrgId: actor.org.id, items: { some: { productId } } }, select: { status: true } });
      if (!order) throw notFound();
      if (order.status !== 'DELIVERED') throw new AppError('ORDER_STATE', 'You can review a product after it is delivered');
      if (await tx.review.count({ where: { productId, orderId: input.orderId } })) throw new AppError('CONFLICT', 'This order was already reviewed');
      const review = await tx.review.create({ data: { productId, userId: actor.userId, orderId: input.orderId, rating: input.rating, body: input.body, locale }, include });
      // Plain SQL, so that a review does not count as an edit of the product.
      await tx.$executeRaw`
        UPDATE "Product" SET ("ratingAvg", "ratingCount") = (SELECT COALESCE(avg(rating), 0)::float8, count(*)::int FROM "Review" WHERE "productId" = ${productId}) WHERE id = ${productId}`;
      return review;
    });
    // A colleague with the order open must not be offered a second review.
    this.realtime.toOrg(actor.org.id, 'order:changed', { orderId: input.orderId });
    void this.translate(row.id, input.body, locale, actor).catch((e: Error) => this.log.warn(e.message));
    return reviewView(row);
  }

  private async translate(id: string, body: string, from: Locale, actor: OrgActor) {
    if (!this.translation.available || !detectLocale(body)) return;
    const done: Partial<Record<Locale, string>> = {};
    for (const to of LOCALES.filter((l) => l !== from)) {
      const r = await this.translation.translate({ text: body, from, to, kind: 'note', actor: { userId: actor.userId, orgId: actor.org.id } });
      // A review has no place to show a figure warning, so a doubtful translation is left out and the original stands.
      if (r.ok) done[to] = r.text;
    }
    await this.prisma.review.updateMany({ where: { id }, data: { bodyTranslations: done } });
  }
}
