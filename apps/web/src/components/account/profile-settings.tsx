'use client';
import { useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { CURRENCIES, LOCALES, LOCALE_META, updateMeSchema, type Currency, type Locale, type Me, type UpdateMeInput } from '@zelo/shared';
import { useRouter } from '@/i18n/routing';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { useToast } from '@/components/ui/feedback';
import { usePreferences } from '@/components/shell/preferences';
import { FormFailure } from './form-parts';
import { Section } from './section';
import { read, refused, useForm } from './use-form';

export function ProfileSettings({ me }: { me: Me }) {
  const t = useTranslations('account');
  const c = useTranslations('common');
  const locale = useLocale() as Locale;
  const router = useRouter();
  const client = useQueryClient();
  const toast = useToast();
  const { currency, setCurrency } = usePreferences();
  const f = useForm();
  return (
    <Section id="profile" title={t('settings.profile.title')}>
      <form
        {...f.props}
        onSubmit={(e) => {
          const get = read(e);
          const name = get('name');
          const language = get('locale') as Locale;
          const money = get('currency') as Currency;
          // Example accounts refuse any name, even the same one, so only what changed is sent.
          const body: UpdateMeInput = { ...(me.isDemo || name === me.name ? {} : { name }), locale: language, currency: money };
          void f.submit(refused(updateMeSchema, body), async () => {
            await api.patch<Me>('/auth/me', body);
            if (money !== currency) setCurrency(money);
            void client.invalidateQueries({ queryKey: ['me'] });
            toast.ok(c('saved'));
            if (language !== locale) router.replace('/settings', { locale: language });
            router.refresh();
          });
        }}
        className="flex flex-col gap-5"
      >
        <FormFailure>{f.failure}</FormFailure>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t('fields.name')} hint={t('settings.profile.nameHint')} error={f.error('name')}><Input name="name" defaultValue={me.name} autoComplete="name" maxLength={80} disabled={me.isDemo} /></Field>
          <Field label={t('fields.email')} hint={t('settings.profile.emailHint')}><Input value={me.email} type="email" readOnly className="bg-mist" /></Field>
          <Field label={c('language')} hint={t('settings.profile.languageHint')}><Select name="locale" key={locale} defaultValue={locale}>{LOCALES.map((l) => <option key={l} value={l} lang={LOCALE_META[l].bcp47}>{LOCALE_META[l].label}</option>)}</Select></Field>
          <Field label={c('currency')} hint={t('settings.profile.currencyHint')}><Select name="currency" key={currency} defaultValue={currency}>{CURRENCIES.map((x) => <option key={x} value={x}>{c(`currencies.${x}`)}</option>)}</Select></Field>
        </div>
        <Button type="submit" busy={f.busy} className="self-start">{c('save')}</Button>
      </form>
    </Section>
  );
}
