'use client';
import { useLocale, useTranslations } from 'next-intl';
import { pickText, type AdminReportRow, type Locale } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { api } from '@/lib/api';
import { Badge } from '@/components/ui/misc';
import { Time } from '@/components/ui/time';
import { ConfirmButton } from './confirm-button';

const link = 'inline-flex min-h-10 items-center font-medium text-navy underline-offset-4 hover:underline';

/** Where to look at the reported thing, and where to act on it. */
function links(r: AdminReportRow, name: string): { view: string | null; manage: string } {
  const x = r.target!;
  const about = (page: string, find: string) => `/admin/${page}?find=${encodeURIComponent(find.slice(0, 100))}`;
  if (r.targetType === 'PRODUCT') return { view: x.visible ? `/product/${x.slug}` : null, manage: about('products', name) };
  if (r.targetType === 'REVIEW') return { view: x.visible ? `/product/${x.slug}` : null, manage: about('users', x.person ?? '') };
  if (x.orgId) return { view: x.visible ? `/suppliers/${x.slug}` : null, manage: `/admin/suppliers?status=ALL#${x.orgId}` };
  return { view: null, manage: about('users', x.person ?? '') };
}

export function ReportsList({ rows }: { rows: AdminReportRow[] }) {
  const t = useTranslations('admin.reports');
  const locale = useLocale() as Locale;
  return (
    <ul className="border-t">
      {rows.map((r) => {
        const x = r.target;
        const kind = t.has(`kinds.${r.targetType}`) ? t(`kinds.${r.targetType}`) : r.targetType;
        const reason = t.has(`reasons.${r.reason}`) ? t(`reasons.${r.reason}`) : r.reason;
        const name = (x && (pickText(x.names, locale) || x.name)) || `${kind} ${r.targetId}`;
        const to = x && links(r, name);
        return (
          <li key={r.id} className="grid gap-x-10 gap-y-3 border-b py-5 lg:grid-cols-[minmax(0,1fr)_auto]">
            <div className="min-w-0 text-sm">
              <p className="flex flex-wrap items-center gap-2"><span className="text-base font-semibold">{reason}</span>{r.resolved && <Badge tone="ok">{t('resolved')}</Badge>}</p>
              <p className="data flex flex-wrap gap-x-3 text-steel"><span>{t('by', { name: r.reporter || t('someone') })}</span><Time value={r.createdAt} format="full" /></p>
              {r.detail && <p className="mt-2 max-w-prose rounded-md bg-mist px-3 py-2.5 break-words whitespace-pre-wrap">{r.detail}</p>}
              <p className="mt-2 break-words"><span className="text-steel">{kind}</span> {x ? <span className="font-medium">{name}</span> : <span className="data break-all">{r.targetId}</span>}</p>
              {x?.person && <p className="mt-1 text-steel">{t(x.automatic ? 'setOffBy' : 'writtenBy', { name: x.person })}</p>}
              {x?.text && <blockquote className="mt-1 max-w-prose border-l-2 pl-3 break-words whitespace-pre-wrap">{x.text}</blockquote>}
              {r.targetType === 'MESSAGE' && x && <p className="mt-1 max-w-prose text-steel">{t(x.text ? 'messageOnly' : 'messageNoText')}</p>}
              {to ? <p className="flex flex-wrap gap-x-5">{to.view && <Link href={to.view} className={link}>{t('open')}</Link>}<Link href={to.manage} className={link}>{t('manage')}</Link></p> : <p className="mt-1 text-steel">{t('gone')}</p>}
            </div>
            {!r.resolved && (
              <ConfirmButton label={t('resolve')} about={t('resolveNamed', { name })} title={t('resolveTitle')} confirm={t('resolve')} done={t('done')} run={() => api.post(`/admin/reports/${r.id}/resolve`)}>
                <p className="break-words"><span className="font-medium">{reason}</span><span className="block text-steel">{name}</span></p>
                <p>{t('resolveBody')}</p>
              </ConfirmButton>
            )}
          </li>
        );
      })}
    </ul>
  );
}
