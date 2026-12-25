'use client';
import { useLocale, useTranslations } from 'next-intl';
import { pickText, type AdminSupplierRow, type AuditRow, type Locale } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { api } from '@/lib/api';
import { Time } from '@/components/ui/time';
import { actionKey, auditFacts } from './audit-text';
import { ConfirmButton } from './confirm-button';
import { Badge, DemoBadge } from '@/components/ui/misc';
import { StatusBadge } from './status';

/** The name or number may have been replaced since this page was read. The server refuses a decision about details no one looked at. */
async function decide(s: AdminSupplierRow, status: 'VERIFIED' | 'REJECTED', note: string) {
  await api.post(`/admin/suppliers/${s.orgId}/decision`, { status, note: note || undefined, seen: { name: s.name, names: s.names, licenseNumber: s.licenseNumber } });
}

const suspend = (s: AdminSupplierRow, reason: string) => api.post(`/admin/suppliers/${s.orgId}/suspend`, { suspended: !s.suspended, reason: reason || undefined });

/** Older decisions stay a click away. */
const RECENT = 3;
function History({ entries }: { entries: AuditRow[] }) {
  const t = useTranslations('admin');
  const locale = useLocale() as Locale;
  if (!entries.length) return null;
  const list = (shown: AuditRow[]) => (
      <ol className="mt-1.5 space-y-1.5 text-sm">
        {shown.map((e) => {
          const f = auditFacts(e, locale);
          const what = e.action === 'supplier.decision' ? t(`suppliers.decided.${f.to === 'VERIFIED' ? 'VERIFIED' : 'REJECTED'}`) : t(`audit.actions.${actionKey(e.action)}`);
          return (
            <li key={e.id} className="border-l-2 pl-3">
              <p><span>{what}</span>{f.names && <span className="ml-2">{t('audit.renamed', f.names)}</span>}<span className="data ml-3 inline-flex gap-x-3 text-xs text-steel"><span>{e.actor ?? t('audit.nobody')}</span><Time value={e.createdAt} format="full" /></span></p>
              {f.note && <p className="break-words whitespace-pre-wrap text-steel">{f.note}</p>}
            </li>
          );
        })}
      </ol>
  );
  return (
    <div className="mt-4">
      <h3 className="text-sm font-medium">{t('suppliers.history')}</h3>
      {list(entries.slice(0, RECENT))}
      {entries.length > RECENT && <details><summary className="inline-flex min-h-10 items-center rounded-sm text-sm font-medium text-navy underline-offset-4 hover:underline">{t('suppliers.older', { count: entries.length - RECENT })}</summary>{list(entries.slice(RECENT))}</details>}
    </div>
  );
}

export function SuppliersList({ rows, history }: { rows: AdminSupplierRow[]; history: Record<string, AuditRow[]> }) {
  const t = useTranslations('admin.suppliers');
  const c = useTranslations('common');
  const locale = useLocale() as Locale;
  return (
    <ul className="border-t">
      {rows.map((s) => {
        const name = pickText(s.names, locale) || s.name;
        const other = Object.values(s.names).find((n) => n && n !== name) ?? (s.name !== name ? s.name : null);
        const entries = history[s.orgId] ?? [];
        const noted = entries.some((e) => e.action === 'supplier.decision' && auditFacts(e, locale).note === s.statusNote);
        const license = s.licenseNumber ? <p className="rounded-md bg-mist px-4 py-3"><span className="block text-sm text-steel">{t('license')}</span><span className="data text-lg font-semibold break-all">{s.licenseNumber}</span></p> : null;
        return (
          <li key={s.orgId} id={s.orgId} className="grid gap-x-10 gap-y-4 border-b py-5 lg:grid-cols-[minmax(0,1fr)_auto]">
            <div className="min-w-0">
              <h2 className="flex flex-wrap items-center gap-2 text-base"><span className="min-w-0 break-words">{name}</span><StatusBadge status={s.status} />{s.suspended && <Badge tone="alert">{t('suspended')}</Badge>}{s.isDemo && <DemoBadge />}</h2>
              {s.suspended && <div className="mt-2 rounded-md bg-alert-tint px-3 py-2 text-sm"><p className="font-medium">{t.rich('suspendedNote', { when: () => <Time value={s.suspended!.since} /> })}</p><p className="break-words whitespace-pre-wrap">{s.suspended.reason}</p></div>}
              {other && <p className="text-sm text-steel">{other}</p>}
              <dl className="data mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-[minmax(0,2fr)_1fr_1fr_1fr]">
                <div className="max-sm:col-span-2"><dt className="text-xs text-steel">{t('license')}</dt><dd className="font-semibold break-all select-all">{s.licenseNumber ?? <span className="font-normal text-steel">{t('noLicense')}</span>}</dd></div>
                <div><dt className="text-xs text-steel">{t('country')}</dt><dd>{c.has(`countries.${s.country}`) ? c(`countries.${s.country}`) : s.country}</dd></div>
                <div><dt className="text-xs text-steel">{t('products')}</dt><dd>{s.products}</dd></div>
                <div><dt className="text-xs text-steel">{t('joined')}</dt><dd><Time value={s.createdAt} /></dd></div>
              </dl>
              {s.statusNote && !noted && <p className="mt-3 text-sm"><span className="text-steel">{t('lastNote')}</span> {s.statusNote}</p>}
              <History entries={entries} />
            </div>
            <div className="flex flex-wrap items-start gap-2 lg:flex-col lg:items-stretch">
              {(s.status === 'PENDING' || s.status === 'REJECTED') && (
                <ConfirmButton key="yes" label={t('verify')} about={t('verifyNamed', { name })} variant={s.status === 'PENDING' ? 'primary' : 'secondary'} title={t('verifyTitle', { name })} confirm={t('verify')} done={t('verified', { name })}
                  note={{ label: t('note'), hint: t('noteHint') }} run={(note) => decide(s, 'VERIFIED', note)}>
                  {license}<p>{t('verifyBody')}</p>
                </ConfirmButton>
              )}
              {(s.status === 'PENDING' || s.status === 'VERIFIED') && (
                <ConfirmButton key="no" label={t(s.status === 'VERIFIED' ? 'revoke' : 'reject')} about={t(s.status === 'VERIFIED' ? 'revokeNamed' : 'rejectNamed', { name })} danger title={t(s.status === 'VERIFIED' ? 'revokeTitle' : 'rejectTitle', { name })} confirm={t(s.status === 'VERIFIED' ? 'revoke' : 'reject')} done={t(s.status === 'VERIFIED' ? 'revoked' : 'rejected', { name })}
                  note={{ label: t('reason'), hint: t('noteHint'), required: t('reasonMissing') }} run={(note) => decide(s, 'REJECTED', note)}>
                  {license}<p>{t(s.status === 'VERIFIED' ? 'revokeBody' : 'rejectBody')}</p>
                </ConfirmButton>
              )}
              {/* One button for both ways, so the keyboard stays on the row. */}
              <ConfirmButton key="open" label={t(s.suspended ? 'reopen' : 'suspend')} about={t(s.suspended ? 'reopenNamed' : 'suspendNamed', { name })} danger={!s.suspended} title={t(s.suspended ? 'reopenTitle' : 'suspendTitle', { name })} confirm={t(s.suspended ? 'reopen' : 'suspend')} done={t(s.suspended ? 'reopened' : 'suspendDone', { name })}
                note={s.suspended ? undefined : { label: t('reason'), hint: t('noteHint'), required: t('reasonMissing') }} run={(reason) => suspend(s, reason)}>
                <p>{t(s.suspended ? 'reopenBody' : 'suspendBody')}</p>
              </ConfirmButton>
              {!s.suspended && <Link href={`/suppliers/${s.slug}`} className="inline-flex min-h-10 items-center px-3 text-sm font-medium text-navy underline-offset-4 hover:underline">{t('storefront')}</Link>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
