import { useFormatter, useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import type { Locale, Storefront } from '@zelo/shared';
import { placeName } from './place';

/** The answers every buyer wants before writing. What the company did not state is said, not hidden. */
export function StoreFacts({ store: s }: { store: Storefront }) {
  const t = useTranslations('product');
  const common = useTranslations('common');
  const format = useFormatter();
  const locale = useLocale() as Locale;
  const amount = (count: number) => t('units.amount', { unit: s.capacityUnit, count });
  const minutes = s.responseMinutes;
  const none = <span className="font-normal text-steel">{t('store.notStated')}</span>;
  const facts: [string, ReactNode][] = [
    [t('store.minimum'), s.minOrderQty ? amount(s.minOrderQty) : none],
    [t('store.capacity'), s.monthlyCapacity ? t('units.monthly', { amount: amount(s.monthlyCapacity) }) : none],
    [t('store.production'), s.leadTimeMinDays !== null && s.leadTimeMaxDays !== null ? t('details.days', { min: s.leadTimeMinDays, max: s.leadTimeMaxDays }) : none],
    [t('store.answers'), minutes === null ? <span className="font-normal text-steel">{t('store.tooFew')}</span> : minutes < 60 ? common('card.minutes', { count: Math.max(1, Math.round(minutes)) }) : common('card.hours', { count: Math.round(minutes / 60) })],
    ...(s.employees ? [[t('store.people'), t('store.peopleCount', { count: s.employees })] as [string, ReactNode]] : []),
    ...(s.foundedYear ? [[t('store.since'), String(s.foundedYear)] as [string, ReactNode]] : []),
  ];
  const long: [string, ReactNode][] = [
    [t('store.does'), s.capabilities.length ? <ul className="flex flex-col gap-1">{s.capabilities.map((c) => <li key={c}>{t(`capabilities.${c}`)}</li>)}</ul> : none],
    [t('store.certifications'), s.certifications.length ? t('store.holds', { list: format.list(s.certifications) }) : none],
    [t('store.exports'), s.exportMarkets.length ? format.list(s.exportMarkets.map((m) => placeName(m, common, locale))) : none],
  ];
  const title = <h2 id="facts-title" className="mb-4 text-xl">{t('store.facts')}</h2>;
  const stated = s.minOrderQty ?? s.monthlyCapacity ?? s.leadTimeMinDays ?? minutes ?? s.employees ?? s.foundedYear;
  if (stated === null && !s.capabilities.length && !s.certifications.length && !s.exportMarkets.length) return <section aria-labelledby="facts-title">{title}<p className="max-w-prose text-steel">{t('store.nothingStated')}</p></section>;
  return (
    <section aria-labelledby="facts-title">
      {title}
      <dl className="grid grid-cols-2 gap-x-6 border-t border-ink md:grid-cols-3 lg:gap-x-10">
        {facts.map(([k, v]) => <div key={k} className="border-b py-3"><dt className="text-sm text-steel">{k}</dt><dd className="data text-lg font-semibold">{v}</dd></div>)}
      </dl>
      <dl className="mt-6 grid gap-x-10 gap-y-6 text-sm md:grid-cols-3">{long.map(([k, v]) => <div key={k}><dt className="mb-1.5 text-steel">{k}</dt><dd>{v}</dd></div>)}</dl>
    </section>
  );
}
