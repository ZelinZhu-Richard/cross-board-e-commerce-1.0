import type { Metadata } from 'next';
import { getFormatter, getLocale, getTranslations, setRequestLocale } from 'next-intl/server';
import { pickText, type AdminReportRow, type AdminSupplierRow, type Locale } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { cn } from '@/lib/cn';
import { serverGet } from '@/lib/server-api';
import { getOverview, requireAdmin } from '@/components/admin/data';
import { isDemoId } from '@/components/admin/demo';
import { formatUsd, sharePercent } from '@/components/admin/format';
import { AdminHeading } from '@/components/admin/heading';
import { SpendChart } from '@/components/admin/spend-chart';
import { DemoBadge } from '@/components/admin/status';
import { Button } from '@/components/ui/button';
import { Time } from '@/components/ui/time';

type Props = { params: Promise<{ locale: string }> };
const SHOWN = 5;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: 'admin.overview' });
  return { title: t('title'), robots: { index: false } };
}

export default async function AdminOverviewPage({ params }: Props) {
  setRequestLocale((await params).locale);
  await requireAdmin();
  const locale = (await getLocale()) as Locale;
  const [t, r, format, o, pending, reports] = await Promise.all([getTranslations('admin.overview'), getTranslations('admin.reports'), getFormatter(), getOverview(), serverGet<AdminSupplierRow[]>('/admin/suppliers?status=PENDING'), serverGet<AdminReportRow[]>('/admin/reports')]);
  const open = reports.filter((x) => !x.resolved);
  const { ai, translations7d: tr } = o;
  const spent = ai.budgetUsd ? Math.min(100, (ai.spentTodayUsd / ai.budgetUsd) * 100) : 100;
  const translated = tr.done + tr.needsReview + tr.failed;
  const more = 'mt-1 inline-flex min-h-10 items-center text-sm font-medium text-navy underline-offset-4 hover:underline';
  const waiting = 'flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b py-3 last:border-b-0';
  return (
    <>
      <AdminHeading title={t('title')} />
      <section aria-labelledby="waiting">
        <h2 id="waiting" className="text-lg">{t('waiting')}</h2>
        {!pending.length && !open.length && <p className="mt-2 text-steel">{t('nothing')}</p>}
        {pending.length > 0 && (
          <div className="mt-3">
            <h3 className="border-b pb-2 text-sm font-medium text-steel">{t('toVerify', { count: pending.length })}</h3>
            <ul>{pending.slice(0, SHOWN).map((s) => (
              <li key={s.orgId} className={waiting}>
                <div className="min-w-0"><p className="flex flex-wrap items-center gap-2 font-medium">{pickText(s.names, locale) || s.name}{isDemoId(s.orgId) && <DemoBadge />}</p><p className="data text-sm break-all text-steel">{s.licenseNumber ? t('license', { number: s.licenseNumber }) : t('noLicense')}</p></div>
                <Button asChild variant="secondary" size="sm" className="h-10"><Link href={`/admin/suppliers#${s.orgId}`}>{t('check')}</Link></Button>
              </li>
            ))}</ul>
            {pending.length > SHOWN && <Link href="/admin/suppliers" className={more}>{t('allSuppliers', { count: pending.length })}</Link>}
          </div>
        )}
        {open.length > 0 && (
          <div className="mt-5">
            <h3 className="border-b pb-2 text-sm font-medium text-steel">{t('toAnswer', { count: o.openReports })}</h3>
            <ul>{open.slice(0, SHOWN).map((x) => (
              <li key={x.id} className={waiting}>
                <div className="min-w-0"><p className="font-medium">{r.has(`reasons.${x.reason}`) ? r(`reasons.${x.reason}`) : x.reason}</p><p className="data line-clamp-2 text-sm break-words text-steel">{r.has(`kinds.${x.targetType}`) ? r(`kinds.${x.targetType}`) : x.targetType}, <Time value={x.createdAt} />{x.detail && `: ${x.detail}`}</p></div>
                <Button asChild variant="secondary" size="sm" className="h-10"><Link href="/admin/reports">{t('check')}</Link></Button>
              </li>
            ))}</ul>
            {open.length > SHOWN && <Link href="/admin/reports" className={more}>{t('allReports', { count: o.openReports })}</Link>}
          </div>
        )}
      </section>

      <section aria-labelledby="ai" className="mt-10 border-t pt-8">
        <h2 id="ai" className="text-lg">{t('ai')}</h2>
        {!ai.configured && <p className="mt-2 rounded-md bg-alert-tint px-3 py-2 text-sm text-alert">{t('aiOff')}</p>}
        <div className="mt-3 max-w-md">
          <p className="data flex flex-wrap items-baseline gap-x-2"><span className="text-2xl font-semibold">{formatUsd(ai.spentTodayUsd, locale)}</span><span className="text-steel">{t('ofBudget', { budget: formatUsd(ai.budgetUsd, locale) })}</span></p>
          <div role="meter" aria-label={t('today')} aria-valuemin={0} aria-valuemax={ai.budgetUsd} aria-valuenow={Math.min(ai.spentTodayUsd, ai.budgetUsd)} aria-valuetext={`${formatUsd(ai.spentTodayUsd, locale)} ${t('ofBudget', { budget: formatUsd(ai.budgetUsd, locale) })}`} className="mt-2 h-2 overflow-hidden rounded-full bg-navy-tint">
            <div className={cn('h-full rounded-full', spent >= 90 ? 'bg-alert' : 'bg-navy')} style={{ width: `${ai.spentTodayUsd > 0 ? Math.max(1, spent) : 0}%` }} />
          </div>
          <p className="mt-2 text-sm text-steel">{spent >= 100 ? t('spent') : t('resets')}</p>
        </div>
        <div className="mt-8 grid gap-10 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <SpendChart daily={ai.daily} />
          <div>
            <h3 className="text-sm font-medium">{t('byFeature')}</h3>
            {ai.byFeature.length ? (
              <table className="data mt-2 w-full text-sm">
                <thead><tr className="border-b text-steel"><th scope="col" className="py-2 text-left font-medium">{t('feature')}</th><th scope="col" className="py-2 pl-3 text-right font-medium">{t('calls')}</th><th scope="col" className="py-2 pl-3 text-right font-medium">{t('failures')}</th><th scope="col" className="py-2 pl-3 text-right font-medium">{t('cost')}</th></tr></thead>
                <tbody>{[...ai.byFeature].sort((a, b) => b.costUsd - a.costUsd).map((f) => (
                  <tr key={f.feature} className="border-b"><th scope="row" className="py-2.5 text-left font-normal">{t.has(`features.${f.feature}`) ? t(`features.${f.feature}`) : f.feature}</th><td className="py-2.5 pl-3 text-right">{format.number(f.calls)}</td><td className={cn('py-2.5 pl-3 text-right', f.failures > 0 && 'font-semibold text-alert')}>{format.number(f.failures)}</td><td className="py-2.5 pl-3 text-right">{formatUsd(f.costUsd, locale)}</td></tr>
                ))}</tbody>
              </table>
            ) : <p className="mt-2 text-sm text-steel">{t('noCalls')}</p>}
          </div>
        </div>
      </section>

      <div className="mt-10 grid gap-10 border-t pt-8 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section aria-labelledby="translation">
          <h2 id="translation" className="text-lg">{t('translation')}</h2>
          {translated ? (
            <table className="data mt-3 w-full text-sm">
              <thead className="sr-only"><tr><th scope="col">{t('result')}</th><th scope="col">{t('messages')}</th></tr></thead>
              <tbody>{([['done', tr.done], ['needsReview', tr.needsReview], ['failed', tr.failed]] as const).map(([key, n]) => (
                <tr key={key} className="border-b align-top first:border-t">
                  <th scope="row" className="py-3 pr-4 text-left font-normal"><span className="font-medium">{t(`results.${key}`)}</span><span className="block text-steel">{t(`resultHints.${key}`)}</span></th>
                  <td className="py-3 text-right whitespace-nowrap"><span className="font-semibold">{format.number(n)}</span> <span className="text-steel">{t('share', { percent: sharePercent(n, translated) })}</span></td>
                </tr>
              ))}</tbody>
            </table>
          ) : <p className="mt-2 text-steel">{t('noTranslations')}</p>}
        </section>
        <section aria-labelledby="totals">
          <h2 id="totals" className="text-lg">{t('totals')}</h2>
          <dl className="data mt-3 text-sm">{(['users', 'buyers', 'suppliers', 'products', 'orders', 'messages7d'] as const).map((k) => <div key={k} className="flex justify-between border-b py-2.5 first:border-t"><dt className="text-steel">{t(`counts.${k}`)}</dt><dd className="font-medium">{format.number(o[k])}</dd></div>)}</dl>
        </section>
      </div>
    </>
  );
}
