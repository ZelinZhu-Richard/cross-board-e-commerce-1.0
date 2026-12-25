import { Injectable } from '@nestjs/common';
import type { CategoryNode, LocalizedText } from '@zelo/shared';
import { onSale } from '../core/on-sale.js';
import { PrismaService } from '../core/prisma.js';
import { text } from '../core/views.js';
import type { Category } from '../generated/prisma/client.js';

/** The whole tree in memory: a few dozen rows, read once per request. */
export class CategoryIndex {
  private readonly byId: Map<string, Category>;
  private readonly bySlug: Map<string, Category>;
  private readonly childrenOf = new Map<string | null, Category[]>();
  constructor(readonly rows: Category[]) {
    this.byId = new Map(rows.map((c) => [c.id, c]));
    this.bySlug = new Map(rows.map((c) => [c.slug, c]));
    for (const c of rows) this.childrenOf.set(c.parentId, [...(this.childrenOf.get(c.parentId) ?? []), c]);
  }
  children(id: string | null) { return this.childrenOf.get(id) ?? []; }

  /** From the top of the tree down to this category. */
  path(id: string): Category[] {
    const path: Category[] = [];
    for (let c = this.byId.get(id); c && !path.includes(c); c = c.parentId ? this.byId.get(c.parentId) : undefined) path.unshift(c);
    return path;
  }
  /** The category and everything below it. Empty when the slug does not exist. */
  idsUnder(slug: string): string[] {
    const root = this.bySlug.get(slug);
    const ids = new Set<string>();
    const visit = (c: Category) => { if (ids.has(c.id)) return; ids.add(c.id); this.children(c.id).forEach(visit); };
    if (root) visit(root);
    return [...ids];
  }
  /**
   * What a product in each category may be called, for search: its own name and the names above it. A name that joins
   * two kinds (衬衫与T恤) is left out for its children, because a polo is not a T恤.
   */
  words(): { ids: string[]; words: string[] } {
    const named = (c: Category, own: boolean) => Object.values(text(c.names)).filter((n) => own || !/[与和及、&,]|\band\b/i.test(n));
    return { ids: this.rows.map((c) => c.id), words: this.rows.map((c) => this.path(c.id).flatMap((x) => named(x, x === c)).join('\n').toLowerCase()) };
  }
  /** Adds each category's products to all its parents, so a count equals what choosing it returns. */
  rollUp(direct: Map<string, number>): Map<string, number> {
    const total = new Map<string, number>();
    for (const [id, n] of direct) for (const c of this.path(id)) total.set(c.id, (total.get(c.id) ?? 0) + n);
    return total;
  }
  facets(direct: Map<string, number>): { slug: string; names: LocalizedText; count: number }[] {
    const total = this.rollUp(direct);
    return this.rows.flatMap((c) => (total.get(c.id) ? [{ slug: c.slug, names: text(c.names), count: total.get(c.id)! }] : [])).sort((a, b) => b.count - a.count || a.slug.localeCompare(b.slug));
  }
}

@Injectable()
export class CategoryService {
  constructor(private readonly prisma: PrismaService) {}

  async index() { return new CategoryIndex(await this.prisma.category.findMany({ orderBy: [{ sortOrder: 'asc' }, { slug: 'asc' }] })); }

  async tree(): Promise<CategoryNode[]> {
    const [index, counts] = await Promise.all([this.index(), this.prisma.product.groupBy({ by: ['categoryId'], where: onSale, _count: { _all: true } })]);
    const total = index.rollUp(new Map(counts.map((c) => [c.categoryId, c._count._all])));
    const node = (c: Category): CategoryNode => ({ id: c.id, slug: c.slug, names: text(c.names), imageUrl: c.imageUrl, productCount: total.get(c.id) ?? 0, children: index.children(c.id).map(node) });
    return index.children(null).map(node);
  }
}
