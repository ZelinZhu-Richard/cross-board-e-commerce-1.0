'use client';
import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { pickText, type LocalizedText, type ManagedStorefront, type Me } from '@zelo/shared';
import { Link, useRouter } from '@/i18n/routing';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { useToast } from '@/components/ui/feedback';
import { Badge } from '@/components/ui/misc';
import { Dialog } from './dialog';
import { FormFailure } from './form-parts';
import { Section } from './section';
import { read, useForm } from './use-form';

type Org = NonNullable<Me['org']>;

export function CompanySettings({ me, org, storefront }: { me: Me; org: Org; storefront: ManagedStorefront | null }) {
  return storefront ? <SupplierName me={me} org={org} storefront={storefront} /> : <BuyerName me={me} org={org} />;
}

function useSaved() {
  const router = useRouter();
  const client = useQueryClient();
  return () => { void client.invalidateQueries({ queryKey: ['me'] }); router.refresh(); };
}

function BuyerName({ me, org }: { me: Me; org: Org }) {
  const t = useTranslations('account');
  const c = useTranslations('common');
  const toast = useToast();
  const saved = useSaved();
  const f = useForm();
  const locked = org.role === 'AGENT' || me.isDemo;
  return (
    <Section id="company" title={t('settings.company.title')} body={org.role === 'AGENT' ? t('settings.company.agentOnly') : undefined}>
      <form
        {...f.props}
        onSubmit={(e) => {
          const companyName = read(e)('companyName');
          void f.submit(companyName ? {} : { companyName: 'companyName' }, async () => { await api.patch('/auth/me', { companyName }); toast.ok(c('saved')); saved(); });
        }}
        className="flex flex-col gap-5"
      >
        <FormFailure>{f.failure}</FormFailure>
        <Field label={t('fields.companyName')} hint={t('settings.company.hintBuyer')} error={f.error('companyName')} className="max-w-md"><Input name="companyName" key={org.name} defaultValue={org.name} autoComplete="organization" maxLength={120} disabled={locked} /></Field>
        {!locked && <Button type="submit" busy={f.busy} className="self-start">{c('save')}</Button>}
      </form>
    </Section>
  );
}

/**
 * A supplier has a name per language, and only the storefront route saves both at once (PATCH /auth/me
 * sets one). It also takes a verified company back to the check when the name changes.
 */
function SupplierName({ me, org, storefront: s }: { me: Me; org: Org; storefront: ManagedStorefront }) {
  const t = useTranslations('account.settings.company');
  const c = useTranslations('common');
  const toast = useToast();
  const saved = useSaved();
  const f = useForm();
  const [asked, setAsked] = useState<LocalizedText | null>(null);
  const locked = org.role === 'AGENT' || me.isDemo;
  const verified = s.status === 'VERIFIED';
  const save = (names: LocalizedText) => f.submit({}, async () => {
    // The route saves the whole storefront, so start from what is stored at this moment.
    const { status: _status, statusNote: _note, slug: _slug, ...now } = await api.get<ManagedStorefront>('/manage/storefront');
    const after = await api.put<ManagedStorefront>('/manage/storefront', { ...now, names });
    toast.ok(verified && after.status === 'PENDING' ? t('savedRecheck') : c('saved'));
    saved();
  });
  return (
    <Section
      id="company" title={t('title')} body={org.role === 'AGENT' ? t('agentOnly') : t('hintSupplier')}
      action={<Badge tone={verified ? 'ok' : s.status === 'REJECTED' ? 'alert' : 'neutral'}>{t(`status.${s.status}`)}</Badge>}
    >
      <form
        {...f.props}
        onSubmit={(e) => {
          const get = read(e);
          const names: LocalizedText = Object.fromEntries((['en', 'zh'] as const).map((l) => [l, get(`name-${l}`)]).filter(([, v]) => v));
          if (!pickText(names, 'en')) { void f.submit({ 'name-en': 'companyName' }, async () => undefined); return; }
          const same = (['en', 'zh'] as const).every((l) => (names[l] ?? '') === (s.names[l] ?? ''));
          if (same) { toast.ok(c('saved')); return; }
          if (verified) setAsked(names); else void save(names);
        }}
        className="flex flex-col gap-5"
      >
        <FormFailure>{f.failure}</FormFailure>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label={t('nameEn')} error={f.error('name-en')}><Input name="name-en" key={`en${s.names.en}`} defaultValue={s.names.en ?? ''} lang="en" maxLength={120} disabled={locked} /></Field>
          <Field label={t('nameZh')}><Input name="name-zh" key={`zh${s.names.zh}`} defaultValue={s.names.zh ?? ''} lang="zh-Hans" maxLength={120} disabled={locked} /></Field>
        </div>
        {verified && !locked && <p className="max-w-prose text-sm">{t('warn')}</p>}
        {!locked && <div className="flex flex-wrap gap-2"><Button type="submit" busy={f.busy}>{c('save')}</Button><Button asChild variant="quiet"><Link href="/selling/storefront">{t('storefront')}</Link></Button></div>}
      </form>
      <Dialog
        open={!!asked} onOpenChange={(o) => !o && setAsked(null)} title={t('confirmTitle')}
        footer={<><Button variant="quiet" onClick={() => setAsked(null)}>{c('cancel')}</Button><Button onClick={() => { const names = asked!; setAsked(null); void save(names); }}>{t('confirm')}</Button></>}
      >
        <p>{t('confirmBody')}</p>
      </Dialog>
    </Section>
  );
}
