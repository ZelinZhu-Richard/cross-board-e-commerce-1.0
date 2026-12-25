'use client';
import { useMemo, useState } from 'react';
import { useLocale, useMessages, useTranslations } from 'next-intl';
import { addressSchema, type AddressInput } from '@zelo/shared';
import { useCountries } from '@/components/account/countries';
import { ApiFailure } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Field, Input, Select } from '@/components/ui/field';

const FIELDS = ['country', 'recipient', 'phone', 'line1', 'line2', 'city', 'region', 'postalCode'] as const;
type FieldName = (typeof FIELDS)[number] | 'label';
export type AddressDraft = Record<FieldName, string>;
type Problem = 'required' | 'short' | 'long';
export type AddressProblems = Partial<Record<FieldName, Problem>>;
export const EMPTY_ADDRESS: AddressDraft = { label: '', country: '', recipient: '', phone: '', line1: '', line2: '', city: '', region: '', postalCode: '' };
const OPTIONAL = new Set<FieldName>(['label', 'line2', 'region']);
const MAX: Record<FieldName, number> = { label: 40, country: 2, recipient: 100, phone: 30, line1: 200, line2: 200, city: 100, region: 100, postalCode: 20 };
const AUTOCOMPLETE: Partial<Record<FieldName, string>> = { country: 'country', recipient: 'name', phone: 'tel', line1: 'address-line1', line2: 'address-line2', city: 'address-level2', region: 'address-level1', postalCode: 'postal-code' };

export const toDraft = (a: Partial<AddressInput> | null | undefined): AddressDraft => ({ ...EMPTY_ADDRESS, ...Object.fromEntries(Object.keys(EMPTY_ADDRESS).map((k) => [k, a?.[k as FieldName] ?? ''])) }) as AddressDraft;

/** The address to send, or what is wrong with each field. Uses the same rules as the server. */
export function readAddress(d: AddressDraft): { address: AddressInput; problems: null } | { address: null; problems: AddressProblems } {
  const filled = Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v.trim()]).filter(([k, v]) => v || !OPTIONAL.has(k as FieldName)));
  const r = addressSchema.safeParse(filled);
  if (r.success) return { address: r.data, problems: null };
  const problems: AddressProblems = {};
  for (const i of r.error.issues) { const f = i.path[0] as FieldName; problems[f] ??= !d[f]?.trim() ? 'required' : i.code === 'too_big' ? 'long' : 'short'; }
  return { address: null, problems };
}
/** Problems the server found, in the same form. */
export function serverProblems(e: unknown, d: AddressDraft): AddressProblems | null {
  if (!(e instanceof ApiFailure) || !e.fields) return null;
  const found = Object.keys(e.fields).map((k) => k.replace(/^address\./, '')).filter((k): k is FieldName => k in EMPTY_ADDRESS);
  return found.length ? Object.fromEntries(found.map((f) => [f, d[f].trim() ? (d[f].length > 20 ? 'long' : 'short') : 'required'])) : null;
}

export function AddressFields({ value, problems, onChange, withLabel, className }: { value: AddressDraft; problems: AddressProblems; onChange: (d: AddressDraft) => void; withLabel?: boolean; className?: string }) {
  const t = useTranslations('buying.address');
  const c = useTranslations('common');
  const countries = useCountries();
  // Tell people about a field again only once they have seen the whole form's result.
  const [touched, setTouched] = useState<{ of: AddressProblems; names: Set<string> }>({ of: problems, names: new Set() });
  const fixed = touched.of === problems ? touched.names : new Set<string>();
  const props = (f: FieldName) => ({
    name: f, value: value[f], maxLength: f === 'country' ? undefined : MAX[f], autoComplete: AUTOCOMPLETE[f] ? `shipping ${AUTOCOMPLETE[f]}` : 'off', required: !OPTIONAL.has(f), 'aria-required': !OPTIONAL.has(f),
    onChange: (e: { target: { value: string } }) => { setTouched({ of: problems, names: new Set([...fixed, f]) }); onChange({ ...value, [f]: e.target.value }); },
  });
  const field = (f: FieldName, wide = false, hint?: string) => {
    const problem = fixed.has(f) ? undefined : problems[f];
    return (
      <Field key={f} label={t(`fields.${f}`)} optional={OPTIONAL.has(f) ? c('optional') : undefined} hint={hint} error={problem && t(`errors.${problem}`)} className={wide ? 'sm:col-span-2' : undefined}>
        {f === 'country' ? <Select {...props(f)}><option value="" disabled>{t('chooseCountry')}</option>{countries.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}</Select> : <Input {...props(f)} type={f === 'phone' ? 'tel' : 'text'} />}
      </Field>
    );
  };
  return (
    <div className={cn('grid gap-4 sm:grid-cols-2', className)}>
      {field('country', true)}{field('recipient')}{field('phone', false, t('phoneHint'))}{field('line1', true)}{field('line2', true)}{field('city')}{field('region')}{field('postalCode')}
      {withLabel && field('label', false, t('labelHint'))}
    </div>
  );
}

export function AddressText({ address: a, className }: { address: Omit<AddressInput, 'isDefault' | 'label'>; className?: string }) {
  const t = useTranslations('common.countries');
  const country = t.has(a.country) ? t(a.country) : a.country;
  const place = [a.line1, a.line2, [a.city, a.region, a.postalCode].filter(Boolean).join(/\p{Script=Han}/u.test(a.city) ? ' ' : ', '), country].filter(Boolean);
  return <address className={cn('text-sm not-italic', className)}><span className="block font-medium">{a.recipient}</span>{place.map((l, i) => <span key={i} className="block wrap-anywhere">{l}</span>)}<span className="data block text-steel">{a.phone}</span></address>;
}
/** Move to the first field that needs attention. */
export const focusFirstProblem = (root: HTMLElement | null) => requestAnimationFrame(() => root?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
