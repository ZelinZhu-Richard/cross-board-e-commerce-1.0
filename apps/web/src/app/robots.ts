import type { MetadataRoute } from 'next';
import { siteUrl } from '@/components/info/site-url';

/** Signed-in areas have nothing for a search engine. Pictures under /api/files stay open. */
const PRIVATE = ['admin', 'cart', 'checkout', 'dashboard', 'designs', 'login', 'messages', 'notifications', 'orders', 'register', 'rfqs', 'saved', 'selling', 'settings'];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: ['/', '/api/files/'], disallow: ['/api/', ...PRIVATE.map((p) => `/*/${p}`)] },
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
