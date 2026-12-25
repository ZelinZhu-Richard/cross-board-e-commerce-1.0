'use client';
import { useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { loginSchema, type DemoLoginInput, type Me } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { api, toQuery } from '@/lib/api';
import { BRAND } from '@/lib/brand';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { useToast } from '@/components/ui/feedback';
import { usePreferences } from '@/components/shell/preferences';
import { FormFailure, PasswordInput } from './form-parts';
import { homeFor } from './next-path';
import { textLink } from './styles';
import { read, refused, useForm } from './use-form';

/** A full page load, so everything drawn on the server knows who is signed in. `next` has passed safeNext. */
export const enter = (me: Me, next: string | null, locale: string) => window.location.assign(`/${locale}${next ?? homeFor(me)}`);

export function LoginForm({ next }: { next: string | null }) {
  const t = useTranslations('account');
  const locale = useLocale();
  const f = useForm();
  return (
    <>
      <h1 className="text-2xl">{t('login.title')}</h1>
      {next && <p className="mt-2 text-steel">{t(/^\/product\/.*[?&]variant=/.test(next) ? 'login.toBuy' : 'login.toContinue')}</p>}
      <form
        {...f.props}
        onSubmit={(e) => {
          const get = read(e);
          const body = { email: get('email'), password: String(new FormData(e.currentTarget).get('password') ?? '') };
          const wrong = refused(loginSchema, body);
          if (!body.password) wrong.password = 'passwordMissing';
          void f.submit(wrong, async () => enter(await api.post<Me>('/auth/login', body), next, locale), { stay: true });
        }}
        className="mt-8 flex flex-col gap-5"
      >
        <FormFailure>{f.failure}</FormFailure>
        <Field label={t('fields.email')} error={f.error('email')}><Input name="email" type="email" autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={200} /></Field>
        <Field label={t('fields.password')} error={f.error('password')}><PasswordInput name="password" autoComplete="current-password" /></Field>
        <Button type="submit" busy={f.busy} className="w-full">{t('login.submit')}</Button>
      </form>
      <details className="group mt-4 text-sm">
        <summary className="inline-flex min-h-10 items-center text-navy underline underline-offset-4 marker:content-none [&::-webkit-details-marker]:hidden">{t('login.forgot')}</summary>
        <p className="mt-1 text-steel">{t('login.forgotBody')}</p>
      </details>
      <p className="mt-2 text-sm">{t.rich('login.new', { brand: BRAND, link: (x) => <Link href={`/register${toQuery({ next })}`} className={`inline-flex min-h-10 items-center ${textLink}`}>{x}</Link> })}</p>
      <DemoSignIn next={next} />
    </>
  );
}

/** Only the example accounts this site has switched on. */
function DemoSignIn({ next }: { next: string | null }) {
  const t = useTranslations('account.login');
  const locale = useLocale();
  const toast = useToast();
  const { config: { demoLogin } } = usePreferences();
  const [busy, setBusy] = useState<string | null>(null);
  const roles = (['buyer', 'supplier', 'admin'] as const).filter((r) => demoLogin[r]);
  if (!roles.length) return null;
  const go = async (as: DemoLoginInput['as']) => {
    setBusy(as);
    try { enter(await api.post<Me>('/auth/demo', { as }), next, locale); } catch (e) { toast.fail(e); setBusy(null); }
  };
  return (
    <section aria-labelledby="demo-title" className="mt-10 border-t pt-8">
      <h2 id="demo-title" className="text-base">{t('demoTitle')}</h2>
      <p className="mt-1.5 text-sm text-steel">{t('demoBody')}</p>
      <div className="mt-4 flex flex-wrap gap-2">{roles.map((r) => <Button key={r} variant="secondary" className="px-3.5 text-sm" busy={busy === r} disabled={!!busy && busy !== r} onClick={() => void go(r)}>{t(`demo.${r}`)}</Button>)}</div>
    </section>
  );
}
