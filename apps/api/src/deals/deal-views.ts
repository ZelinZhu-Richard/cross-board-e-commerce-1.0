import type { DesignVersionView, DesignView, QuoteRevisionView, QuoteView, RfqCardView, SpecFields, SpecView } from '@zelo/shared';
import { asCurrency, asLocale, text } from '../core/views.js';
import { fileView } from '../files/files.service.js';
import type { Prisma } from '../generated/prisma/client.js';

type Sides = { buyerOrgId: string; supplierOrgId: string };
const sideOf = (orgId: string, c: Sides): 'BUYER' | 'SUPPLIER' => (orgId === c.buyerOrgId ? 'BUYER' : 'SUPPLIER');
/** Names of the people who created records, looked up once per request. */
export type People = Map<string, string>;

export const quoteInclude = { revisions: { orderBy: { version: 'desc' } }, order: { select: { id: true, number: true, status: true } }, conversation: { select: { buyerOrgId: true, supplierOrgId: true } } } as const satisfies Prisma.QuoteInclude;
export type QuoteRow = Prisma.QuoteGetPayload<{ include: typeof quoteInclude }>;

export function quoteView(q: QuoteRow, people: People): QuoteView {
  const revisions = q.revisions.map((r): QuoteRevisionView => ({
    id: r.id, version: r.version, specVersion: r.specVersion, proposedBy: sideOf(r.proposedByOrgId, q.conversation), createdBy: { id: r.createdById, name: people.get(r.createdById) ?? '' },
    currency: asCurrency(r.currency), items: r.items as unknown as QuoteRevisionView['items'], fees: r.fees as unknown as QuoteRevisionView['fees'], shippingCost: r.shippingCost,
    incoterm: r.incoterm as QuoteRevisionView['incoterm'], incotermPlace: r.incotermPlace ?? undefined, leadTimeDays: r.leadTimeDays, leadTimeFrom: r.leadTimeFrom as QuoteRevisionView['leadTimeFrom'], validUntil: r.validUntil.toISOString(),
    milestones: r.milestones as unknown as QuoteRevisionView['milestones'], note: r.note ?? undefined, noteLocale: asLocale(r.noteLocale) ?? undefined, translations: r.translations as QuoteRevisionView['translations'], designVersionIds: r.designVersionIds,
    subtotal: r.subtotal, total: r.total, createdAt: r.createdAt.toISOString(),
  }));
  const latest = revisions[0];
  // Expiry is a fact about time, so it is worked out on read and never waits for a job to run.
  const expired = q.status === 'OPEN' && latest !== undefined && new Date(latest.validUntil) < new Date();
  return {
    id: q.id, number: q.number, conversationId: q.conversationId, status: expired ? 'EXPIRED' : q.status, revisions,
    acceptedVersion: revisions.find((r) => r.id === q.acceptedRevisionId)?.version ?? null, orderId: q.order?.id ?? null,
    waitingFor: q.status === 'OPEN' && !expired && latest ? (latest.proposedBy === 'BUYER' ? 'SUPPLIER' : 'BUYER') : null,
  };
}

export const designInclude = { versions: { orderBy: { version: 'desc' }, include: { file: true, approvals: true, orders: { where: { order: { status: { not: 'CANCELLED' } } }, select: { orderId: true }, take: 1 } } }, conversation: { select: { buyerOrgId: true, supplierOrgId: true } } } as const satisfies Prisma.DesignInclude;
export type DesignRow = Prisma.DesignGetPayload<{ include: typeof designInclude }>;
/** Which company each person acted for is not stored on versions; membership decides. */
export function designView(d: DesignRow, people: People, orgOf: Map<string, string>): DesignView {
  const versions = d.versions.map((v): DesignVersionView => ({
    id: v.id, designId: d.id, version: v.version, baseVersionId: v.baseVersionId, instructions: v.instructions, locale: asLocale(v.locale) ?? 'en', instructionTranslations: text(v.instructionTranslations),
    status: v.status, error: v.error, file: v.file ? fileView(v.file) : null, source: v.source, automatic: v.automatic, createdBy: { id: v.createdById, name: people.get(v.createdById) ?? '', orgId: orgOf.get(v.createdById) ?? '' },
    approvedBy: v.approvals.map((a) => sideOf(a.orgId, d.conversation)), createdAt: v.createdAt.toISOString(),
  }));
  const agreedVersionId = versions.find((v) => v.approvedBy.length === 2)?.id ?? null;
  return { id: d.id, conversationId: d.conversationId, title: d.title, versions, agreedVersionId, agreedInOrder: d.versions.some((v) => v.id === agreedVersionId && v.orders.length > 0) };
}

export function specView(s: Prisma.SpecRevisionGetPayload<object>, people: People, orgOf: Map<string, string>): SpecView {
  return {
    id: s.id, version: s.version, fields: s.fields as SpecFields, locale: asLocale(s.locale) ?? 'en', translations: (s.translations ?? {}) as SpecView['translations'], source: s.source,
    createdBy: { id: s.createdById, name: people.get(s.createdById) ?? '', orgId: orgOf.get(s.createdById) ?? '' }, createdAt: s.createdAt.toISOString(),
  };
}

export const rfqCardView = (r: Prisma.RfqGetPayload<object>): RfqCardView => ({
  id: r.id, number: r.number, title: r.title, details: r.details, locale: asLocale(r.locale) ?? 'en', fields: r.fields as SpecFields,
  closesAt: r.closesAt?.toISOString() ?? null, closed: r.closedAt !== null || (r.closesAt !== null && r.closesAt < new Date()),
});
