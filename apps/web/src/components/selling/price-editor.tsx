'use client';
import { Plus, Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { CURRENCIES, type Currency } from '@zelo/shared';
import { cn } from '@/lib/cn';
import { CURRENCY_SIGN } from '@/lib/parse';
import { Button, IconButton } from '@/components/ui/button';
import { Checkbox, Field, Input, Select } from '@/components/ui/field';
import { Section, Trouble } from './form-parts';
import { MAX_TIERS, rowKey, tierRangeOf, tierWarning, type TierRow } from './product-form';
import type { SectionProps } from './product-editor';

export function PriceEditor({ form: f, problems, edit }: SectionProps) {
  const t = useTranslations('selling.price');
  const err = useTranslations('selling.errors');
  const c = useTranslations('common');
  const bad = (k: string) => (problems[k] ? err(problems[k]) : null);
  const put = (key: string, patch: Partial<TierRow>) => edit((x) => ({ tiers: x.tiers.map((r) => (r.key === key ? { ...r, ...patch } : r)) }), 'priceTiers', 'retailPrice');
  return (
    <Section id="price" title={t('title')}>
      <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:gap-x-6 xl:grid-cols-4">
        <Field label={t('currency')}><Select value={f.currency} onChange={(e) => edit({ currency: e.target.value as Currency })}>{CURRENCIES.map((x) => <option key={x} value={x}>{c(`currencies.${x}`)}</option>)}</Select></Field>
        <Field label={`${t('retail')} (${CURRENCY_SIGN[f.currency]})`} hint={t('retailHint')} error={bad('retailPrice')}><Input className="data" inputMode="decimal" value={f.retailPrice} onChange={(e) => edit({ retailPrice: e.target.value }, 'retailPrice', 'variants')} /></Field>
        <Field label={`${t('sample')} (${CURRENCY_SIGN[f.currency]})`} hint={t('sampleHint')} error={bad('samplePrice')}><Input className="data" inputMode="decimal" value={f.samplePrice} onChange={(e) => edit({ samplePrice: e.target.value }, 'samplePrice')} /></Field>
        <Field label={t('moq')} hint={t('moqHint')} error={bad('moq')}><Input className="data" inputMode="numeric" value={f.moq} onChange={(e) => edit({ moq: e.target.value }, 'moq', 'priceTiers')} /></Field>
      </div>
      <h3 className="mt-8 text-base">{t('tiers')}</h3>
      <p className="mt-0.5 mb-3 text-sm text-steel">{t('tiersBody')}</p>
      {problems.priceTiers && <Trouble>{err(problems.priceTiers)}</Trouble>}
      {f.tiers.length > 0 && (
        <ol className="max-w-3xl divide-y border-y">
          {f.tiers.map((r, i) => {
            const range = tierRangeOf(f.tiers, i);
            const warn = tierWarning(f, i);
            const wrong = bad(`priceTiers.${i}.minQty`) ?? bad(`priceTiers.${i}.unitPrice`);
            return (
              <li key={r.key} className="grid grid-cols-[1fr_1fr_2.5rem] items-center gap-x-3 gap-y-1 py-3 sm:grid-cols-[8.5rem_8.5rem_1fr_2.5rem]">
                <label className="text-sm"><span className={cn('mb-1 block text-xs text-steel', i && 'sm:sr-only')}>{t('from')}</span><Input className="data h-10" inputMode="numeric" aria-label={t('fromOf', { n: i + 1 })} aria-invalid={problems[`priceTiers.${i}.minQty`] ? true : undefined} value={r.minQty} onChange={(e) => put(r.key, { minQty: e.target.value })} /></label>
                <label className="text-sm"><span className={cn('mb-1 block text-xs text-steel', i && 'sm:sr-only')}>{t('each')} ({CURRENCY_SIGN[f.currency]})</span><Input className="data h-10" inputMode="decimal" aria-label={t('eachOf', { n: i + 1 })} aria-invalid={problems[`priceTiers.${i}.unitPrice`] ? true : undefined} value={r.price} onChange={(e) => put(r.key, { price: e.target.value })} /></label>
                <IconButton label={t('remove', { n: i + 1 })} className="size-10 self-end sm:order-1" onClick={() => edit((x) => ({ tiers: x.tiers.filter((y) => y.key !== r.key) }), 'priceTiers', 'retailPrice')}><Trash2 className="size-4.5" /></IconButton>
                <div className="col-span-3 self-end sm:col-span-1 sm:pb-2.5"><p className="data text-sm text-steel">{range && (range.to === null ? t('rangeUp', { from: range.from }) : t('range', { from: range.from, to: range.to }))}</p></div>
                {(wrong || warn) && <div className="order-2 col-span-full" aria-live="polite">{wrong ? <Trouble>{wrong}</Trouble> : <p className="text-xs font-medium">{t(`warn.${warn!}`)}</p>}</div>}
              </li>
            );
          })}
        </ol>
      )}
      {f.tiers.length < MAX_TIERS && <Button size="sm" variant="quiet" className="mt-2 h-10" icon={<Plus className="size-4" aria-hidden />} onClick={() => edit((x) => ({ tiers: [...x.tiers, { key: rowKey(), minQty: x.tiers.length ? '' : x.moq, price: '' }] }), 'priceTiers', 'retailPrice')}>{t('add')}</Button>}
    </Section>
  );
}

export function DeliveryEditor({ form: f, problems, edit }: SectionProps) {
  const t = useTranslations('selling.delivery');
  const c = useTranslations('common');
  const p = useTranslations('selling.errors');
  const bad = (k: string) => (problems[k] ? p(problems[k]) : null);
  return (
    <Section id="delivery" title={t('title')}>
      <div className="grid grid-cols-2 gap-x-4 gap-y-5 sm:gap-x-6 xl:grid-cols-4">
        <Field label={t('leadMin')} error={bad('leadTimeMinDays')}><Input className="data" inputMode="numeric" value={f.leadMin} onChange={(e) => edit({ leadMin: e.target.value }, 'leadTimeMinDays', 'leadTimeMaxDays')} /></Field>
        <Field label={t('leadMax')} error={bad('leadTimeMaxDays')}><Input className="data" inputMode="numeric" value={f.leadMax} onChange={(e) => edit({ leadMax: e.target.value }, 'leadTimeMaxDays')} /></Field>
        <Field label={`${t('shipping')} (${CURRENCY_SIGN[f.currency]})`} hint={t('shippingHint')} error={bad('retailShipping')}><Input className="data" inputMode="decimal" value={f.shipping} onChange={(e) => edit({ shipping: e.target.value }, 'retailShipping')} /></Field>
        <Field label={t('weight')} optional={c('optional')} error={bad('weightGrams')}><Input className="data" inputMode="numeric" value={f.weight} onChange={(e) => edit({ weight: e.target.value }, 'weightGrams')} /></Field>
      </div>
      <div className="mt-6 grid gap-x-6 gap-y-3 md:grid-cols-2">
        <div><Checkbox label={t('ready')} className="min-h-10 font-medium" checked={f.readyToShip} onChange={(e) => edit({ readyToShip: e.target.checked })} /><p className="pl-7 text-xs text-steel">{t('readyHint')}</p></div>
        <div><Checkbox label={t('custom')} className="min-h-10 font-medium" checked={f.customizable} onChange={(e) => edit({ customizable: e.target.checked })} /><p className="pl-7 text-xs text-steel">{t('customHint')}</p></div>
      </div>
    </Section>
  );
}
