import { pickText, type Locale, type ProductDetail } from '@zelo/shared';

/** JSON that is safe inside a <script> element: supplier text cannot close the tag or open another. */
export const safeJson = (value: unknown) => JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

/** Search engines read this. Only the retail offer is stated: wholesale prices depend on the quantity. */
export function productData(p: ProductDetail, locale: Locale, origin: string, url: string) {
  const absolute = (u: string) => new URL(u, origin).toString();
  return [
    {
      '@context': 'https://schema.org', '@type': 'Product', name: pickText(p.title, locale), description: pickText(p.description, locale) || undefined, url,
      image: p.images.filter((i) => !i.isAi).map((i) => absolute(i.url)), category: p.categoryPath.map((c) => pickText(c.names, locale)).join(' > ') || undefined,
      brand: { '@type': 'Brand', name: pickText(p.supplier.names, locale) || p.supplier.name },
      ...(p.weightGrams ? { weight: { '@type': 'QuantitativeValue', value: p.weightGrams, unitCode: 'GRM' } } : {}),
      ...(p.ratingCount ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: Number(p.ratingAvg.toFixed(1)), reviewCount: p.ratingCount } } : {}),
      ...(p.retailPrice === null ? {} : {
        offers: {
          '@type': 'Offer', url, price: (p.retailPrice / 100).toFixed(2), priceCurrency: p.currency, itemCondition: 'https://schema.org/NewCondition',
          availability: `https://schema.org/${!p.readyToShip ? 'MadeToOrder' : p.variants.some((v) => v.stock > 0) ? 'InStock' : 'OutOfStock'}`,
          seller: { '@type': 'Organization', name: pickText(p.supplier.names, locale) || p.supplier.name },
          shippingDetails: { '@type': 'OfferShippingDetails', shippingRate: { '@type': 'MonetaryAmount', value: (p.retailShipping / 100).toFixed(2), currency: p.currency } },
        },
      }),
    },
    {
      '@context': 'https://schema.org', '@type': 'BreadcrumbList',
      itemListElement: p.categoryPath.map((c, i) => ({ '@type': 'ListItem', position: i + 1, name: pickText(c.names, locale), item: absolute(`/${locale}/market?category=${encodeURIComponent(c.slug)}`) })),
    },
  ];
}
