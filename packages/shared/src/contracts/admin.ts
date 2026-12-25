import { z } from 'zod';
import type { VerificationStatus, ProductStatus } from './catalog.js';
import { localizedTextSchema, type LocalizedText } from './common.js';

/*
 * Every route needs platform role ADMIN and writes an audit log entry when it changes something.
 * GET  /admin/overview                    -> AdminOverview
 * GET  /admin/suppliers?status            -> AdminSupplierRow[]
 * POST /admin/suppliers/:orgId/decision   DecisionInput -> AdminSupplierRow
 * POST /admin/suppliers/:orgId/suspend    { suspended, reason } -> AdminSupplierRow      hides the company and its products; orders and chats stay
 * GET  /admin/products?q                  -> AdminProductRow[]      newest 100
 * POST /admin/products/:id/block          { blocked, reason } -> AdminProductRow
 * GET  /admin/users?q                     -> AdminUserRow[]
 * POST /admin/users/:id/disable           { disabled } -> AdminUserRow      ends their sessions
 * GET  /admin/reports                     -> AdminReportRow[]
 * POST /admin/reports/:id/resolve         -> {ok}
 * GET  /admin/audit                       -> AuditRow[]            newest 200
 * POST /reports                           ReportInput -> {ok}      any signed-in user
 */
export interface AdminOverview {
  users: number; buyers: number; suppliers: number; pendingSuppliers: number; products: number; orders: number; messages7d: number; openReports: number;
  ai: { budgetUsd: number; spentTodayUsd: number; configured: boolean; byFeature: { feature: string; calls: number; costUsd: number; failures: number }[]; daily: { date: string; costUsd: number }[] };
  translations7d: { done: number; needsReview: number; failed: number };
}
export interface AdminSupplierRow { orgId: string; slug: string; name: string; names: LocalizedText; country: string; status: VerificationStatus; licenseNumber: string | null; products: number; createdAt: string; statusNote: string | null; isDemo: boolean;
  /** Why it is hidden from buyers. Null while it is open. */
  suspended: { reason: string; since: string } | null }
export const decisionSchema = z.object({ status: z.enum(['VERIFIED', 'REJECTED']), note: z.string().trim().max(500).optional(),
  /** What the administrator was looking at. If the supplier changed it since, the decision stops with CONFLICT. */
  seen: z.object({ name: z.string().max(300), names: localizedTextSchema, licenseNumber: z.string().max(100).nullable() }),
});
export const suspendSchema = z.object({ suspended: z.boolean(), reason: z.string().trim().max(500).optional() })
  .refine((v) => !v.suspended || v.reason, { path: ['reason'], message: 'Write a reason' });
export interface AdminProductRow { id: string; slug: string; title: LocalizedText; supplierName: string; status: ProductStatus; createdAt: string; isDemo: boolean }
export const blockSchema = z.object({ blocked: z.boolean(), reason: z.string().trim().max(500).optional() });
export interface AdminUserRow { id: string; name: string; email: string; orgName: string | null; orgType: string | null; disabled: boolean; createdAt: string; isDemo: boolean }
export const disableSchema = z.object({ disabled: z.boolean() });
/** What a report is about. `text` is the review or the one reported message; `person` wrote it. Null when it is gone. */
/** `automatic`: an AI picture the site drew from the chat. Nobody sent it; `person` wrote the message that set it off. */
export interface ReportTarget { automatic?: boolean; names: LocalizedText; name: string; slug: string | null; visible: boolean; orgId: string | null; person: string | null; text: string | null }
export interface AdminReportRow { id: string; reporter: string; targetType: string; targetId: string; target: ReportTarget | null; reason: string; detail: string | null; resolved: boolean; createdAt: string }
export interface AuditRow { id: string; actor: string | null; action: string; target: string | null; detail: Record<string, unknown>; createdAt: string }
export const REPORT_REASONS = ['SPAM', 'FRAUD', 'COUNTERFEIT', 'ABUSE', 'OTHER'] as const;
export const reportSchema = z.object({ targetType: z.enum(['PRODUCT', 'SUPPLIER', 'MESSAGE', 'REVIEW']), targetId: z.string().min(1).max(64), reason: z.enum(REPORT_REASONS), detail: z.string().trim().max(1000).optional() });
export type ReportInput = z.input<typeof reportSchema>;
