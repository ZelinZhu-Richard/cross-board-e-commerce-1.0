/**
 * The limits people are told about. The real ones live in apps/api/src/ai/ai.service.ts (PER_ORG), the
 * upload service, the shared contracts and components/catalog/use-compare.ts. Change them together.
 */
export const LIMITS = { translate: 120, assist: 20, image: 20, listing: 10, perMessage: 10, size: 15, suppliers: 10, pictures: 12, variants: 60, compare: 4 };
