import { Injectable } from '@nestjs/common';
import type { ProductCard, SupplierCard } from '@zelo/shared';
import { notFound } from '../core/errors.js';
import { onSale, openSupplier } from '../core/on-sale.js';
import { PrismaService } from '../core/prisma.js';
import { ProductService } from './products.service.js';
import { SupplierService } from './suppliers.service.js';

/** Saving and unsaving are safe to repeat. */
@Injectable()
export class SavedService {
  constructor(private readonly prisma: PrismaService, private readonly products: ProductService, private readonly suppliers: SupplierService) {}

  async list(userId: string): Promise<{ products: ProductCard[]; suppliers: SupplierCard[] }> {
    const rows = await this.prisma.savedProduct.findMany({ where: { userId, product: onSale }, orderBy: { createdAt: 'desc' }, take: 200, select: { productId: true } });
    const [products, suppliers] = await Promise.all([this.products.cards(rows.map((r) => r.productId)), this.suppliers.saved(userId)]);
    return { products, suppliers };
  }
  async saveProduct(userId: string, productId: string) {
    if (!(await this.prisma.product.count({ where: { id: productId, ...onSale } }))) throw notFound();
    await this.prisma.savedProduct.createMany({ data: [{ userId, productId }], skipDuplicates: true });
    return { ok: true };
  }
  async unsaveProduct(userId: string, productId: string) {
    await this.prisma.savedProduct.deleteMany({ where: { userId, productId } });
    return { ok: true };
  }
  async saveSupplier(userId: string, orgId: string) {
    if (!(await this.prisma.organization.count({ where: { id: orgId, ...openSupplier } }))) throw notFound();
    await this.prisma.savedSupplier.createMany({ data: [{ userId, orgId }], skipDuplicates: true });
    return { ok: true };
  }
  async unsaveSupplier(userId: string, orgId: string) {
    await this.prisma.savedSupplier.deleteMany({ where: { userId, orgId } });
    return { ok: true };
  }
}
