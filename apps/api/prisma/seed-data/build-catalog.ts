import { readFileSync } from 'node:fs';
import path from 'node:path';
import { productInputSchema, storefrontInputSchema, tierPrice } from '@zelo/shared';
import type { Prisma } from '../../src/generated/prisma/client.js';
import { stageFlow } from '../../src/orders/stages.js';
import { CATEGORIES, type CategorySeed } from './categories.js';
import { ORGS, PEOPLE } from './companies.js';
import { daysFrom, id, json, person, type Problems } from './kit.js';
import { ORDERS, REVIEWS } from './orders.js';
import { BAGS } from './products-bags.js';
import { HATS } from './products-hats.js';
import { SHIRTS } from './products-shirts.js';
import { SHOES } from './products-shoes.js';
import type { Bi, ProductSeed, SpecKey } from './types.js';

export interface Photo { id: string; category: string; url: string; credit: string; alt_en: string; alt_zh: string }
export const PHOTOS = JSON.parse(readFileSync(path.join(import.meta.dirname, 'photos.json'), 'utf8')) as Photo[];
export const PRODUCTS: ProductSeed[] = [...BAGS, ...HATS, ...SHIRTS, ...SHOES];

/** The cap sits at the right of a wide photo, so a centre crop would cut it off. */
const FOCUS: Record<string, string> = { 'mustard-yellow-baseball-cap': '&crop=focalpoint&fp-x=0.72&fp-y=0.65&fp-z=1.8' };
const photo = (key: string) => {
  const p = PHOTOS.find((x) => x.id === key);
  if (!p) throw new Error(`No photo "${key}"`);
  return p;
};
export const imageUrl = (key: string, w = 1200, h = 1200) => `${photo(key).url}?auto=format&fit=crop&w=${w}&h=${h}&q=80${FOCUS[key] ?? ''}`;

const LABELS: Record<SpecKey, Bi> = {
  material: { en: 'Material', zh: '材质' }, lining: { en: 'Lining', zh: '里料' }, dimensions: { en: 'Dimensions', zh: '尺寸' }, capacity: { en: 'Capacity', zh: '容量' },
  closure: { en: 'Closure', zh: '开合方式' }, strap: { en: 'Strap', zh: '肩带与提手' }, brim: { en: 'Brim', zh: '帽檐' }, crown: { en: 'Crown', zh: '帽身' },
  fabricWeight: { en: 'Fabric weight', zh: '克重' }, fit: { en: 'Fit', zh: '版型' }, collar: { en: 'Collar', zh: '领型' }, care: { en: 'Care', zh: '洗护' },
  sole: { en: 'Sole', zh: '鞋底' }, upper: { en: 'Upper', zh: '鞋面' }, heel: { en: 'Heel', zh: '鞋跟' }, print: { en: 'Print', zh: '印花工艺' }, yarn: { en: 'Yarn', zh: '纱线' }, packing: { en: 'Packing', zh: '包装' },
};

export const productTitle = (key: string): Bi => findProduct(key).title;
export function findProduct(key: string): ProductSeed {
  const p = PRODUCTS.find((x) => x.id === key);
  if (!p) throw new Error(`No demo product "${key}"`);
  return p;
}

export function buildCategories() {
  const flat = (list: CategorySeed[], parent: string | null): (Prisma.CategoryCreateManyInput & { parentSlug: string | null })[] =>
    list.flatMap((c, i) => [{ id: id('category', c.slug), slug: c.slug, parentSlug: parent, names: json(c.names), imageUrl: imageUrl(c.photo), sortOrder: i }, ...flat(c.children ?? [], c.slug)]);
  return flat(CATEGORIES, null);
}

export function buildPeople(now: Date) {
  const joined = daysFrom(now, -420);
  const users: Prisma.UserCreateManyInput[] = PEOPLE.map((p) => ({
    id: person(p.key).id, email: p.email, name: p.name, locale: p.locale, currency: p.locale === 'zh' && p.org !== 'larkmoor' ? 'CNY' : 'USD', passwordHash: null, isDemo: true,
    platformRole: p.key === 'admin' ? 'ADMIN' : 'USER', createdAt: joined,
  }));
  const memberships: Prisma.MembershipCreateManyInput[] = PEOPLE.flatMap((p) => (p.org ? [{ id: id('member', p.key), userId: person(p.key).id, orgId: id('org', p.org), role: p.role, createdAt: joined }] : []));
  return { users, memberships };
}

export function buildOrgs(now: Date, problems: Problems) {
  const orgs: Prisma.OrganizationCreateManyInput[] = [];
  const profiles: Prisma.SupplierProfileCreateManyInput[] = [];
  ORGS.forEach((o, i) => {
    orgs.push({ id: id('org', o.key), type: o.type, slug: o.slug, name: o.names.en, names: json(o.names), country: o.country, city: o.city, isDemo: true, createdAt: daysFrom(now, -420 + i) });
    const s = o.supplier;
    if (!s) return;
    const storefront = {
      names: o.names, city: o.city, country: o.country, tagline: s.tagline, about: s.about, shippingPolicy: s.shipping, returnPolicy: s.returns, foundedYear: s.founded, employees: s.employees, monthlyCapacity: s.monthlyCapacity,
      leadTimeMinDays: s.lead[0], leadTimeMaxDays: s.lead[1], minOrderQty: s.minOrder, capabilities: s.capabilities, certifications: s.certifications, exportMarkets: s.markets,
      bannerUrl: imageUrl(s.banner, 1600, 600), logoUrl: null, galleryUrls: s.gallery.map((g) => imageUrl(g, 1200, 900)), accentColor: s.accent, featuredProductIds: s.featured.map((f) => id('product', f)),
    };
    const parsed = storefrontInputSchema.safeParse(storefront);
    if (!parsed.success) problems.add(o.key, parsed.error.message);
    for (const [field, text] of Object.entries({ tagline: s.tagline, about: s.about, shipping: s.shipping, returns: s.returns })) problems.translation(`${o.key} ${field}`, text.en, 'en', text.zh);
    for (const f of s.featured) problems.expect(findProduct(f).org === o.key, o.key, `features another company's product ${f}`);
    const { names: _names, city: _city, country: _country, ...profile } = storefront;
    profiles.push({
      ...profile, tagline: json(s.tagline), about: json(s.about), shippingPolicy: json(s.shipping), returnPolicy: json(s.returns), orgId: id('org', o.key), status: s.status, capacityUnit: s.capacityUnit, verifiedAt: s.status === 'VERIFIED' ? daysFrom(now, -400) : null,
      // An unverified company has not sent a license yet.
      licenseNumber: s.status === 'UNVERIFIED' ? null : `DEMO-${o.key.toUpperCase()}-0001`,
    });
  });
  return { orgs, profiles };
}

/** Units per size: more in the middle of the range, like real stock. */
function spread(total: number, sizes: number): number[] {
  const weights = Array.from({ length: sizes }, (_, i) => 1 + Math.min(i, sizes - 1 - i));
  const sum = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => Math.round((total * w) / sum));
}

export function variantsOf(p: ProductSeed) {
  return p.colors.flatMap((color, c) => {
    const sizes = p.sizes ?? [undefined];
    const stock = spread(c === 0 ? p.stock : Math.round(p.stock * 0.6), sizes.length);
    return sizes.map((size, s) => ({
      id: id('variant', p.id, c, s), sku: [p.sku, String(c + 1).padStart(2, '0'), ...(size ? [size.replace(/[^A-Za-z0-9-]/g, '')] : [])].join('-'), options: { color, ...(size ? { size } : {}) }, priceDelta: 0, stock: stock[s]!,
    }));
  });
}
/** What the cart would charge for one piece: a wholesale tier once it is reached, else the retail price. */
export const unitPrice = (p: ProductSeed, quantity: number, sample: boolean) => {
  const tier = tierPrice(p.tiers.map(([minQty, price]) => ({ minQty, unitPrice: price })), quantity);
  return sample ? { price: p.sample, wholesale: false } : tier !== null ? { price: tier, wholesale: true } : { price: p.retail, wholesale: false };
};

export function buildProducts(now: Date, problems: Problems) {
  const products: Prisma.ProductCreateManyInput[] = [];
  const translations: Prisma.ProductTranslationCreateManyInput[] = [];
  const images: Prisma.ProductImageCreateManyInput[] = [];
  const variants: Prisma.ProductVariantCreateManyInput[] = [];
  const tiers: Prisma.PriceTierCreateManyInput[] = [];
  PRODUCTS.forEach((p, i) => {
    const productId = id('product', p.id);
    const shot = photo(p.id);
    const specs = p.specs.map(([key, en, zh]) => ({ key, label: LABELS[key], value: { en, zh } }));
    const alt = { en: shot.alt_en, zh: shot.alt_zh };
    const options = variantsOf(p);
    const image = { url: imageUrl(p.id), alt, isAi: false, credit: shot.credit };
    const parsed = productInputSchema.safeParse({
      categoryId: id('category', p.category), sku: p.sku, title: p.title, description: p.description, currency: p.currency, retailPrice: p.retail, samplePrice: p.sample, moq: p.tiers[0]![0],
      priceTiers: p.tiers.map(([minQty, price]) => ({ minQty, unitPrice: price })), leadTimeMinDays: p.lead[0], leadTimeMaxDays: p.lead[1], readyToShip: !!p.ready, customizable: !!p.custom, weightGrams: p.grams,
      retailShipping: p.shipping, specs, tags: p.tags, images: [image], variants: options.map(({ id: _id, ...v }) => v),
    });
    if (!parsed.success) problems.add(p.id, parsed.error.message);
    problems.expect(p.tiers.every(([q, price], n) => n === 0 || (q > p.tiers[n - 1]![0] && price < p.tiers[n - 1]![1])), p.id, 'prices must fall as the quantity grows');
    problems.expect(p.retail === null || p.retail > p.tiers[0]![1], p.id, 'retail must cost more than wholesale');
    problems.pair(`${p.id} title`, p.title);
    problems.translation(`${p.id} description`, p.description.en, 'en', p.description.zh);
    for (const s of specs) problems.pair(`${p.id} ${s.key}`, s.value);

    const reviews = REVIEWS.filter((r) => r.product === p.id);
    const delivered = ORDERS.filter((o) => o.stages.length > 0 && o.stages.length === stageFlow({ kind: o.kind, quoteId: null }).length - 1);
    const publishedAt = daysFrom(now, -(130 + ((i * 37) % 200)));
    products.push({
      id: productId, slug: p.id, orgId: id('org', p.org), categoryId: id('category', p.category), status: 'PUBLISHED', sku: p.sku, currency: p.currency, retailPrice: p.retail, samplePrice: p.sample, moq: p.tiers[0]![0],
      leadTimeMinDays: p.lead[0], leadTimeMaxDays: p.lead[1], readyToShip: !!p.ready, customizable: !!p.custom, weightGrams: p.grams, shipFrom: { cerropardo: 'MX', ribalonga: 'PT' }[p.org] ?? 'CN', retailShipping: p.shipping,
      specs: json(specs), tags: p.tags, isDemo: true, publishedAt, createdAt: publishedAt,
      ratingAvg: reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0, ratingCount: reviews.length,
      soldCount: delivered.flatMap((o) => o.items).filter((x) => x.product === p.id).reduce((s, x) => s + x.quantity, 0),
    });
    for (const locale of ['en', 'zh'] as const) translations.push({ id: id('text', p.id, locale), productId, locale, title: p.title[locale], description: p.description[locale], source: 'HUMAN' });
    images.push({ ...image, id: id('image', p.id), productId, alt: json(alt), sortOrder: 0 });
    options.forEach((v, n) => variants.push({ ...v, productId, options: json(v.options), sortOrder: n }));
    p.tiers.forEach(([minQty, price]) => tiers.push({ id: id('tier', p.id, minQty), productId, minQty, unitPrice: price }));
  });
  return { products, translations, images, variants, tiers };
}
