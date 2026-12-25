'use client';
import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { registerSchema, type Me, type OrgType, type RegisterInput } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { api, toQuery } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { CountrySelect, FormFailure, PasswordInput } from './form-parts';
import { enter } from './login-form';
import { textLink } from './styles';
import { read, refused, useForm } from './use-form';

const CHOICES = [['BUYER', 'buyer'], ['SUPPLIER', 'supplier']] as const;

/** A new account: with its own company, or inside the company an invite link belongs to. */
export function RegisterForm({ next, startAs, inviteToken }: { next: string | null; startAs?: OrgType; inviteToken?: string }) {
  const t = useTranslations('account');
  const c = useTranslations('common');
  const locale = useLocale() as RegisterInput['locale'];
  const f = useForm();
  const [type, setType] = useState<OrgType | null>(startAs ?? null);
  const signIn = `/login${toQuery({ next })}`;
  const link = (href: string) => (x: React.ReactNode) => <Link href={href} className={textLink}>{x}</Link>;
  return (
    <form
      {...f.props}
      onSubmit={(e) => {
        const get = read(e);
        const password = String(new FormData(e.currentTarget).get('password') ?? '');
        const person = { name: get('name'), email: get('email'), password, locale };
        const body: RegisterInput = inviteToken ? { ...person, inviteToken } : { ...person, accountType: type ?? undefined, companyName: get('companyName') || undefined, country: get('country') || undefined };
        const wrong = refused(registerSchema, body);
        // The schema looks at these only once the single fields are right. People should see everything at once.
        if (!inviteToken) {
          if (!type) wrong.accountType = 'accountType';
          if (type === 'SUPPLIER' && !body.companyName) wrong.companyName = 'companyName';
          if (!body.country) wrong.country = 'country';
        }
        void f.submit(wrong, async () => enter(await api.post<Me>('/auth/register', body), next, locale), { stay: true });
      }}
      className="mt-8 flex flex-col gap-5"
    >
      <FormFailure>{f.failure}</FormFailure>
      {!inviteToken && (
        <fieldset aria-describedby="type-hint">
          <legend className="text-sm font-medium">{t('register.type')}</legend>
          <div className="mt-2 divide-y rounded-md border border-line-strong">
            {CHOICES.map(([value, key]) => (
              <label key={value} className={cn('flex cursor-pointer items-start gap-3 px-4 py-3 transition-colors first:rounded-t-md last:rounded-b-md hover:bg-mist has-focus-visible:outline-2 has-focus-visible:outline-navy', type === value && 'bg-navy-tint hover:bg-navy-tint')}>
                <input type="radio" name="accountType" value={value} checked={type === value} onChange={() => setType(value)} aria-invalid={f.wrong.accountType ? true : undefined} aria-describedby={f.wrong.accountType ? 'type-error' : undefined} className="mt-1 size-4.5 shrink-0 accent-navy outline-none" />
                <span><span className="block font-medium">{t(`register.${key}`)}</span><span className="block text-sm text-steel">{t(`register.${key}Body`)}</span></span>
              </label>
            ))}
          </div>
          <p id="type-hint" className="mt-1.5 text-xs text-steel">{t('register.typeHint')}</p>
          {f.error('accountType') && <p id="type-error" role="alert" className="mt-1.5 text-xs font-medium text-alert">{f.error('accountType')}</p>}
        </fieldset>
      )}
      {!inviteToken && type && (
        <Field key={type} label={t('fields.companyName')} optional={type === 'BUYER' ? c('optional') : undefined} hint={type === 'SUPPLIER' ? t('register.companySupplierHint') : t('register.companyBuyerHint')} error={f.error('companyName')}>
          <Input name="companyName" autoComplete="organization" maxLength={120} />
        </Field>
      )}
      {!inviteToken && <Field label={t('fields.country')} error={f.error('country')}><CountrySelect current={locale === 'zh' ? 'CN' : undefined} /></Field>}
      <Field label={t('fields.name')} error={f.error('name')}><Input name="name" autoComplete="name" maxLength={80} /></Field>
      <div>
        <Field label={t('fields.email')} hint={t('register.emailHint')} error={f.error('email')}>
          <Input name="email" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} maxLength={200} />
        </Field>
        {f.wrong.email === 'taken' && !inviteToken && <Link href={signIn} className={`inline-flex min-h-10 items-center text-sm ${textLink}`}>{t('register.taken')}</Link>}
      </div>
      <Field label={t('fields.password')} hint={t('register.passwordHint')} error={f.error('password')}><PasswordInput name="password" autoComplete="new-password" /></Field>
      <Button type="submit" busy={f.busy} className="w-full">{inviteToken ? t('invite.submit') : t('register.submit')}</Button>
      <p className="text-sm text-steel">{t.rich('register.terms', { terms: link('/legal/terms'), privacy: link('/legal/privacy') })}</p>
    </form>
  );
}
