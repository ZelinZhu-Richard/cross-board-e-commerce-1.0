'use client';
import { useTranslations } from 'next-intl';
import { changePasswordSchema, type Me } from '@zelo/shared';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { useToast } from '@/components/ui/feedback';
import { FormFailure, PasswordInput } from './form-parts';
import { Section } from './section';
import { useForm } from './use-form';

export function PasswordSettings({ me }: { me: Me }) {
  const t = useTranslations('account.settings.password');
  const toast = useToast();
  const f = useForm();
  if (me.isDemo) return <Section id="password" title={t('title')}><p className="text-steel">{t('demo')}</p></Section>;
  return (
    <Section id="password" title={t('title')} body={t('body')}>
      <form
        {...f.props}
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const data = new FormData(form);
          const body = { current: String(data.get('current') ?? ''), next: String(data.get('next') ?? '') };
          const issues = changePasswordSchema.safeParse(body).error?.issues ?? [];
          void f.submit(Object.fromEntries(issues.map((i) => [String(i.path[0]), i.path[0] === 'current' ? 'passwordMissing' : 'next'])), async () => {
            await api.post('/auth/password', body);
            form.reset();
            toast.ok(t('done'));
          });
        }}
        className="flex max-w-md flex-col gap-5"
      >
        <FormFailure>{f.failure}</FormFailure>
        {/* Tells password managers which account this is. */}
        <input type="text" name="username" autoComplete="username" defaultValue={me.email} hidden readOnly />
        <Field label={t('current')} hint={t('forgot')} error={f.error('current')}><PasswordInput name="current" autoComplete="current-password" /></Field>
        <Field label={t('next')} hint={t('nextHint')} error={f.error('next')}><PasswordInput name="next" autoComplete="new-password" /></Field>
        <Button type="submit" busy={f.busy} className="self-start">{t('submit')}</Button>
      </form>
    </Section>
  );
}
