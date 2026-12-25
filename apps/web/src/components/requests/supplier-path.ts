import { toQuery } from '@/lib/api';

export const PAGE_SIZE = 8;
export interface SupplierFilter { category: string; capability: string; quantity: number | null }
/** Used by the server for the first page and by the browser for the rest, so both ask the same thing. */
export const supplierPath = (f: SupplierFilter, page = 1) => `/suppliers${toQuery({ category: f.category, capability: f.capability, quantity: f.quantity, page, pageSize: PAGE_SIZE })}`;
