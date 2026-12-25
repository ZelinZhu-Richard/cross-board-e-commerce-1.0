/**
 * Whether a record came from the demo data. The admin rows do not carry isDemo, but the seed gives its
 * records fixed ids with this prefix and the database never makes such an id itself.
 */
export const isDemoId = (id: string) => id.startsWith('demo_') || id.startsWith('demo-');
