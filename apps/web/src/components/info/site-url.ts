/** The public address of the site. WEB_ORIGIN may list several, the first is the main one. */
export const siteUrl = () => (process.env.WEB_ORIGIN ?? 'http://localhost:3000').split(',')[0]!.trim().replace(/\/$/, '');
