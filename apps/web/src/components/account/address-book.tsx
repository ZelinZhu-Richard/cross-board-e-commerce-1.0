'use client';
import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { addressSchema, type Address, type AddressInput } from '@zelo/shared';
import { api } from '@/lib/api';
import { Button, IconButton } from '@/components/ui/button';
import { Checkbox, Field, Input } from '@/components/ui/field';
import { useToast } from '@/components/ui/feedback';
import { Badge } from '@/components/ui/misc';
import { useRowFocus } from '@/components/ui/use-row-focus';
import { useCountryName } from './countries';
import { Dialog } from './dialog';
import { CountrySelect, FormFailure } from './form-parts';
import { Section } from './section';
import { read, refused, useForm } from './use-form';

/** Printed the way the address is read: a Chinese address goes from large to small, others the other way. */
function AddressLines({ a }: { a: Address }) {
  const country = useCountryName();
  const lines = a.country === 'CN'
    ? [[country(a.country), a.region, a.city].filter(Boolean).join(' '), [a.line1, a.line2].filter(Boolean).join(' '), a.postalCode]
    : [[a.line1, a.line2].filter(Boolean).join(', '), [a.city, [a.region, a.postalCode].filter(Boolean).join(' ')].filter(Boolean).join(', '), country(a.country)];
  return <address className="mt-1 text-sm break-words text-steel not-italic">{lines.map((l, n) => <span key={n} className="block">{l}</span>)}<span className="data mt-1 block">{a.phone}</span></address>;
}

export function AddressBook({ initial, shared }: { initial: Address[]; shared: boolean }) {
  const t = useTranslations('account.settings.addresses');
  const c = useTranslations('common');
  const toast = useToast();
  const client = useQueryClient();
  const { data: list } = useQuery({ queryKey: ['addresses'], queryFn: ({ signal }) => api.get<Address[]>('/addresses', signal), initialData: initial });
  const [editing, setEditing] = useState<Address | 'new' | null>(null);
  const [removing, setRemoving] = useState<Address | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useRowFocus();
  const refresh = () => client.invalidateQueries({ queryKey: ['addresses'] });
  const act = async (id: string, work: () => Promise<unknown>, done: string) => {
    setBusy(id);
    try { await work(); await refresh(); toast.ok(done); setRemoving(null); } catch (e) { toast.fail(e); void refresh(); } finally { setBusy(null); }
  };
  // The server takes a whole address, so send the one it holds now and not the one this page was opened with.
  const makeDefault = async (id: string) => { const now = (await api.get<Address[]>('/addresses')).find((x) => x.id === id); if (now) await api.patch(`/addresses/${id}`, { ...now, isDefault: true }); };
  const nameOf = (a: Address) => a.label || a.recipient;
  return (
    <Section id="addresses" title={t('title')} body={shared ? undefined : t('body')} action={<Button size="sm" variant="secondary" className="h-10" icon={<Plus className="size-4" aria-hidden />} onClick={() => setEditing('new')}>{t('add')}</Button>}>
      {list.length ? (
        <ul className="divide-y border-y">
          {list.map((a) => (
            <li key={a.id} className="flex items-start gap-3 py-4">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium"><span className="break-words">{a.recipient}</span>{a.label && <span className="text-sm font-normal text-steel">{a.label}</span>}{a.isDefault && <Badge>{t('isDefault')}</Badge>}</p>
                <AddressLines a={a} />
                {!a.isDefault && <Button size="sm" variant="quiet" className="mt-1 -ml-3 h-10" busy={busy === a.id} onClick={() => void act(a.id, () => makeDefault(a.id), c('saved'))}>{t('makeDefault')}</Button>}
              </div>
              <div className="flex shrink-0"><IconButton label={t('editOne', { name: nameOf(a) })} onClick={() => setEditing(a)}><Pencil className="size-4.5" aria-hidden /></IconButton><IconButton label={t('removeOne', { name: nameOf(a) })} onClick={() => setRemoving(a)}><Trash2 className="size-4.5" aria-hidden /></IconButton></div>
            </li>
          ))}
        </ul>
      ) : <p className="border-y py-5 text-steel">{t('empty')}</p>}

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)} title={editing === 'new' ? t('add') : t('editTitle')}>
        {editing && <AddressForm start={editing === 'new' ? null : editing} first={!list.length} onCancel={() => setEditing(null)} onSaved={async () => { await refresh(); setEditing(null); toast.ok(t('saved')); }} />}
      </Dialog>
      <Dialog
        open={!!removing} onOpenChange={(o) => !o && setRemoving(null)} title={t('removeTitle')} description={t('removeBody')}
        footer={<><Button variant="quiet" onClick={() => setRemoving(null)}>{c('cancel')}</Button><Button variant="danger" busy={busy === removing?.id} onClick={() => void act(removing!.id, () => api.delete(`/addresses/${removing!.id}`), t('removed'))}>{c('remove')}</Button></>}
      >
        {removing && <div><p className="font-medium">{removing.recipient}</p><AddressLines a={removing} /></div>}
      </Dialog>
    </Section>
  );
}

function AddressForm({ start, first, onCancel, onSaved }: { start: Address | null; first: boolean; onCancel: () => void; onSaved: () => Promise<void> }) {
  const t = useTranslations('account.settings.addresses');
  const c = useTranslations('common');
  const f = useForm();
  const zh = useLocale() === 'zh';
  const fields = {
    country: <Field key="country" label={useTranslations('account.fields')('country')} error={f.error('country')}><CountrySelect current={start?.country ?? (zh ? 'CN' : undefined)} /></Field>,
    region: <Field key="region" label={t('region')} optional={c('optional')} error={f.error('region')}><Input name="region" defaultValue={start?.region} autoComplete="address-level1" maxLength={100} /></Field>,
    city: <Field key="city" label={t('city')} error={f.error('city')}><Input name="city" defaultValue={start?.city} autoComplete="address-level2" maxLength={100} /></Field>,
    line1: <Field key="line1" label={t('line1')} error={f.error('line1')} className="sm:col-span-2"><Input name="line1" defaultValue={start?.line1} autoComplete="address-line1" maxLength={200} /></Field>,
    line2: <Field key="line2" label={t('line2')} optional={c('optional')} error={f.error('line2')} className="sm:col-span-2"><Input name="line2" defaultValue={start?.line2} autoComplete="address-line2" maxLength={200} /></Field>,
    postalCode: <Field key="postalCode" label={t('postalCode')} error={f.error('postalCode')}><Input name="postalCode" defaultValue={start?.postalCode} autoComplete="postal-code" maxLength={20} /></Field>,
  };
  const order = zh ? (['country', 'region', 'city', 'postalCode', 'line1', 'line2'] as const) : (['country', 'postalCode', 'line1', 'line2', 'city', 'region'] as const);
  return (
    <form
      {...f.props}
      onSubmit={(e) => {
        const get = read(e);
        // Emptied fields are sent as empty text: leaving them out would keep the old value.
        const body: AddressInput = {
          recipient: get('recipient'), phone: get('phone'), country: get('country'), line1: get('line1'), line2: get('line2'), city: get('city'), region: get('region'), postalCode: get('postalCode'), label: get('label'),
          isDefault: get('isDefault') === 'on' || !!start?.isDefault,
        };
        void f.submit(refused(addressSchema, body), async () => { await (start ? api.patch(`/addresses/${start.id}`, body) : api.post('/addresses', body)); await onSaved(); });
      }}
      className="grid gap-5 sm:grid-cols-2"
    >
      <div className="empty:hidden sm:col-span-2"><FormFailure>{f.failure}</FormFailure></div>
      <Field label={t('recipient')} error={f.error('recipient')}><Input name="recipient" defaultValue={start?.recipient} autoComplete="name" maxLength={100} /></Field>
      <Field label={t('phone')} hint={t('phoneHint')} error={f.error('phone')}><Input name="phone" type="tel" defaultValue={start?.phone} autoComplete="tel" maxLength={30} /></Field>
      {order.map((k) => fields[k])}
      <Field label={t('label')} optional={c('optional')} error={f.error('label')} className="sm:col-span-2"><Input name="label" defaultValue={start?.label} placeholder={t('labelExample')} maxLength={40} /></Field>
      {!start?.isDefault && <Checkbox name="isDefault" defaultChecked={first} label={t('defaultLabel')} className="min-h-10 sm:col-span-2" />}
      <div className="flex flex-wrap justify-end gap-2 sm:col-span-2"><Button variant="quiet" onClick={onCancel}>{c('cancel')}</Button><Button type="submit" busy={f.busy}>{t('save')}</Button></div>
    </form>
  );
}
