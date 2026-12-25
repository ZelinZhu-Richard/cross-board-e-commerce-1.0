import { Injectable } from '@nestjs/common';
import type { cartAddSchema, CartView } from '@zelo/shared';
import type { z } from 'zod';
import type { OrgActor } from '../auth/session.js';
import { AppError, notFound } from '../core/errors.js';
import { onSale } from '../core/on-sale.js';
import { PrismaService, type Tx } from '../core/prisma.js';
import { cartInclude, cartView, MAX_QUANTITY, MAX_SAMPLES, type CartRow } from './pricing.js';

const MAX_LINES = 100;
/** Waiting for a busy row is normal under load; failing after two seconds is not. */
export const TX_OPTIONS = { maxWait: 8000, timeout: 15_000 } as const;

/** One lock per person: adding, changing and buying a cart happen one after another, never half and half. */
export async function lockCart(tx: Tx, userId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`cart|${userId}`}, 0))`;
}
/**
 * Keeps these products as they are until the transaction ends: no price change, block or removed variant in between.
 * A supplier saving a product locks it first and its variants second, so everyone else must do the same or the two
 * deadlock. The "C" order is the one JavaScript sorts ids in.
 */
export async function holdProducts(tx: Tx, variantIds: string[]) {
  if (variantIds.length) await tx.$queryRaw`SELECT id FROM "Product" WHERE id IN (SELECT "productId" FROM "ProductVariant" WHERE id = ANY(${variantIds}::text[])) ORDER BY id COLLATE "C" FOR SHARE`;
}
export const cartRows = (tx: Tx, userId: string): Promise<CartRow[]> => tx.cartItem.findMany({ where: { userId }, include: cartInclude, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });

function checkQuantity(quantity: number, isSample: boolean) {
  const max = isSample ? MAX_SAMPLES : MAX_QUANTITY;
  if (quantity > max) throw new AppError('VALIDATION', `At most ${max} per line`, { quantity: `At most ${max}` });
}

@Injectable()
export class CartService {
  constructor(private readonly prisma: PrismaService) {}

  async view(actor: OrgActor): Promise<CartView> { return cartView(await cartRows(this.prisma, actor.userId)); }

  private change(actor: OrgActor, work: (tx: Tx) => Promise<void>): Promise<CartView> {
    return this.prisma.$transaction(async (tx) => {
      await lockCart(tx, actor.userId);
      await work(tx);
      return cartView(await cartRows(tx, actor.userId));
    }, TX_OPTIONS);
  }

  add(actor: OrgActor, input: z.output<typeof cartAddSchema>) {
    return this.change(actor, async (tx) => {
      const { variantId, isSample } = input;
      await holdProducts(tx, [variantId]);
      const variant = await tx.productVariant.findFirst({ where: { id: variantId, product: onSale }, include: { product: { select: { samplePrice: true } } } });
      if (!variant) throw notFound();
      if (isSample && variant.product.samplePrice === null) throw new AppError('VALIDATION', 'This product has no samples', { isSample: 'No samples' });
      const line = await tx.cartItem.findUnique({ where: { userId_variantId_isSample: { userId: actor.userId, variantId, isSample } } });
      const quantity = (line?.quantity ?? 0) + input.quantity;
      checkQuantity(quantity, isSample);
      await this.put(tx, actor.userId, { productId: variant.productId, variantId, isSample, quantity });
    });
  }

  /** Create the line or set its quantity. The caller holds the cart lock. */
  private async put(tx: Tx, userId: string, line: { productId: string; variantId: string; isSample: boolean; quantity: number }) {
    const { variantId, isSample, quantity } = line;
    const changed = await tx.cartItem.updateMany({ where: { userId, variantId, isSample }, data: { quantity } });
    if (changed.count) return;
    if ((await tx.cartItem.count({ where: { userId } })) >= MAX_LINES) throw new AppError('VALIDATION', 'The cart is full');
    await tx.cartItem.create({ data: { userId, ...line } });
  }

  setQuantity(actor: OrgActor, id: string, quantity: number) {
    return this.change(actor, async (tx) => {
      const line = await tx.cartItem.findFirst({ where: { id, userId: actor.userId } });
      if (!line) throw notFound();
      checkQuantity(quantity, line.isSample);
      await tx.cartItem.update({ where: { id }, data: { quantity } });
    });
  }

  /** Removing something already gone is a success, so a double click is harmless. */
  remove(actor: OrgActor, id: string) {
    return this.change(actor, async (tx) => { await tx.cartItem.deleteMany({ where: { id, userId: actor.userId } }); });
  }

  /**
   * Put the lines of an earlier order back, as far as they are still sold. A line already in the cart
   * is raised to the ordered quantity, not added to, so repeating the click changes nothing.
   */
  refill(actor: OrgActor, items: { variantId: string | null; quantity: number }[], isSample: boolean) {
    return this.change(actor, async (tx) => {
      const ids = items.flatMap((i) => i.variantId ?? []);
      await holdProducts(tx, ids);
      const variants = await tx.productVariant.findMany({
        where: { id: { in: ids }, product: { ...onSale, ...(isSample ? { samplePrice: { not: null } } : {}) } }, select: { id: true, productId: true },
      });
      if (!variants.length) throw new AppError('OUT_OF_STOCK', 'Nothing from this order is sold any more');
      const existing = await tx.cartItem.findMany({ where: { userId: actor.userId, isSample } });
      for (const v of variants) {
        const wanted = items.filter((i) => i.variantId === v.id).reduce((s, i) => s + i.quantity, 0);
        const quantity = Math.max(existing.find((e) => e.variantId === v.id)?.quantity ?? 0, Math.min(wanted, isSample ? MAX_SAMPLES : MAX_QUANTITY));
        await this.put(tx, actor.userId, { productId: v.productId, variantId: v.id, isSample, quantity });
      }
    });
  }
}
