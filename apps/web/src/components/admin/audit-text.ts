import type { AdminProductRow, AdminSupplierRow, AdminUserRow, AuditRow, LocalizedText } from '@zelo/shared';
import { pickText, type Locale } from '@zelo/shared';

/** Message keys cannot hold a dot. */
export const actionKey = (action: string) => action.replaceAll('.', '_');

export const AREAS = ['supplier', 'product', 'user', 'team', 'report', 'other'] as const;
export type Area = (typeof AREAS)[number];
export function areaOf(action: string): Area {
  const head = action.split('.')[0] === 'account' ? 'user' : action.split('.')[0];
  return (AREAS as readonly string[]).includes(head!) ? (head as Area) : 'other';
}

export interface Target { name: string; href: string }
/** The log stores ids. These lists know the names of the newest records, the rest stay ids. */
export function targetNames(locale: Locale, suppliers: AdminSupplierRow[], products: AdminProductRow[], users: AdminUserRow[]): Map<string, Target> {
  return new Map<string, Target>([
    ...suppliers.map((s) => [s.orgId, { name: pickText(s.names, locale) || s.name, href: `/admin/suppliers?status=ALL#${s.orgId}` }] as const),
    ...products.map((p) => { const name = pickText(p.title, locale); return [p.id, { name: name || p.id, href: `/admin/products?find=${encodeURIComponent(name.slice(0, 100))}` }] as const; }),
    ...users.map((u) => [u.id, { name: u.name, href: `/admin/users?find=${encodeURIComponent(u.email)}` }] as const),
  ]);
}

export interface AuditFacts { from: string | null; to: string | null; names: { from: string; to: string } | null; note: string | null; role: string | null; subject: string | null; figuresDiffer: boolean }
const str = (v: unknown) => (typeof v === 'string' && v ? v : null);
/** The parts of an entry's detail people can use. What each action stores differs, so nothing is assumed to be there. */
export function auditFacts(row: Pick<AuditRow, 'action' | 'detail'>, locale: Locale): AuditFacts {
  const d = row.detail;
  const isText = (v: unknown): v is LocalizedText => typeof v === 'object' && v !== null;
  return {
    from: str(d.from), to: str(d.to), names: isText(d.from) && isText(d.to) ? { from: pickText(d.from, locale), to: pickText(d.to, locale) } : null,
    note: str(d.note) ?? str(d.reason), role: str(d.role), subject: str(d.targetId), figuresDiffer: d.figuresMatch === false,
  };
}
