import type { ManagedStorefront } from '@zelo/shared';

export type Gap = 'products' | 'logo' | 'banner' | 'about' | 'aboutOther' | 'facts' | 'policies' | 'featured' | 'gallery' | 'verify';
/** Where each gap is filled in. */
export const GAP_LINK: Record<Gap, string> = {
  products: '/selling/products/new', logo: '/selling/storefront#top', banner: '/selling/storefront#top', about: '/selling/storefront#company', aboutOther: '/selling/storefront#company', facts: '/selling/storefront#facts',
  policies: '/selling/storefront#policies', featured: '/selling/storefront#featured', gallery: '/selling/storefront#gallery', verify: '/selling/storefront#verification',
};

/** What a buyer would miss on this storefront, most important first. */
export function shopGaps(s: ManagedStorefront, published: number): Gap[] {
  const gaps: Gap[] = [];
  if (!published) gaps.push('products');
  if (!s.about.en && !s.about.zh) gaps.push('about');
  else if (!s.about.en || !s.about.zh) gaps.push('aboutOther');
  if (!s.bannerUrl) gaps.push('banner');
  if (!s.logoUrl) gaps.push('logo');
  if (s.monthlyCapacity === null || s.leadTimeMaxDays === null) gaps.push('facts');
  if (!Object.values(s.shippingPolicy).some(Boolean) || !Object.values(s.returnPolicy).some(Boolean)) gaps.push('policies');
  if (published && !s.featuredProductIds.length) gaps.push('featured');
  if (!s.galleryUrls.length) gaps.push('gallery');
  if (s.status === 'UNVERIFIED' || s.status === 'REJECTED') gaps.push('verify');
  return gaps;
}
