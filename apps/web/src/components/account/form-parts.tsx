'use client';
import { useState, type ComponentProps, type ReactNode } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Input, Select } from '@/components/ui/field';
import { useCountries } from './countries';

/** Password with a button to read what was typed. Works as the control inside a Field. */
export function PasswordInput(props: Omit<ComponentProps<'input'>, 'type'>) {
  const t = useTranslations('account.password');
  const [shown, setShown] = useState(false);
  const label = shown ? t('hide') : t('show');
  return (
    <div className="relative">
      <Input {...props} type={shown ? 'text' : 'password'} maxLength={200} autoCapitalize="none" autoCorrect="off" spellCheck={false} className="pr-12" />
      <button type="button" onClick={() => setShown(!shown)} aria-label={label} title={label} className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-md text-steel transition-colors hover:text-ink">
        {shown ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
      </button>
    </div>
  );
}

export function CountrySelect({ current, ...props }: ComponentProps<'select'> & { current?: string }) {
  const t = useTranslations('account.fields');
  const countries = useCountries();
  return (
    <Select name="country" autoComplete="country" defaultValue={current ?? ''} {...props}>
      {!current && <option value="" disabled>{t('chooseCountry')}</option>}
      {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
    </Select>
  );
}

/** Something went wrong that belongs to no single field. */
export const FormFailure = ({ children }: { children: ReactNode }) => (children ? <p role="alert" data-failure tabIndex={-1} className="rounded-md bg-alert-tint px-3 py-2.5 text-sm font-medium text-alert">{children}</p> : null);
