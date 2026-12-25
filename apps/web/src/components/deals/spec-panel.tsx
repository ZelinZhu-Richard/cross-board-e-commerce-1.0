'use client';
import { useRef, useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { CURRENCIES, SPEC_FIELDS, type ConversationDetail, type Currency, type Locale, type SpecFields, type SpecView } from '@zelo/shared';
import { ApiFailure, api } from '@/lib/api';
import { fromMinor, toCount, toMinor } from '@/lib/parse';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { EmptyState, ErrorState, Skeleton, useToast } from '@/components/ui/feedback';
import { Badge } from '@/components/ui/misc';
import { Time } from '@/components/ui/time';
import { usePreferences } from '@/components/shell/preferences';
import { SpecRows } from './spec-rows';

const LONG = new Set<string>(['materials', 'logo', 'packaging', 'notes']);

const shownValue = (f: keyof SpecFields, fields: SpecFields) => (f === 'targetPrice' ? fromMinor(fields.targetPrice?.amount) : String(fields[f] ?? ''));

/**
 * `current` is the newest saved version and may move while someone types. The form keeps the version it
 * started from, so the server can tell, and shows what the other side changed before letting it be replaced.
 */
export function SpecForm({ draft, current, conversationId, onDone, onStale }: { draft: SpecFields | null; current: SpecView | null; conversationId: string; onDone: () => void; onStale: () => void }) {
  const [base, setBase] = useState({ version: current?.version ?? 0, fields: current?.fields ?? {} });
  const [start] = useState<SpecFields>({ ...base.fields, ...draft });
  const [fromAi] = useState(!!draft);
  const form = useRef<HTMLFormElement>(null);
  // Fixed for the life of the form, so switching the site's currency cannot look like an edit.
  const preferred = usePreferences().currency;
  const [currency] = useState(preferred);
  const newer = current && current.version > base.version ? current : null;
  const theirs = newer ? SPEC_FIELDS.filter((f) => JSON.stringify(newer.fields[f]) !== JSON.stringify(base.fields[f])) : [];
  /** Take their change wherever this form still shows the old value; keep whatever was typed here. */
  const catchUp = () => {
    for (const f of theirs) {
      // An amount means nothing without its currency: both follow, or both stay as typed.
      const unit = f === 'targetPrice' ? (form.current?.elements.namedItem('currency') as HTMLSelectElement | null) : null;
      if (unit && unit.value !== (base.fields.targetPrice?.currency ?? currency)) continue;
      const el = form.current?.elements.namedItem(f) as HTMLInputElement | HTMLTextAreaElement | null;
      if (!el || el.value.trim() !== shownValue(f, base.fields)) continue;
      el.value = shownValue(f, newer!.fields);
      if (unit) unit.value = newer!.fields.targetPrice?.currency ?? currency;
    }
    setBase({ version: newer!.version, fields: newer!.fields });
  };
  const t = useTranslations('deals.spec');
  const c = useTranslations('common');
  const locale = useLocale() as Locale;
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const get = (k: string) => String(data.get(k) ?? '').trim();
    const fields: Record<string, unknown> = {};
    const bad: Record<string, string> = {};
    for (const f of SPEC_FIELDS) {
      const v = get(f);
      if (!v) continue;
      if (f === 'quantity') { const n = toCount(v); if (n) fields.quantity = n; else bad.quantity = t('badQuantity'); }
      else if (f === 'targetPrice') { const n = toMinor(v); if (n !== null) fields.targetPrice = { amount: n, currency: get('currency') as Currency }; else bad.targetPrice = t('badPrice'); }
      else fields[f] = v;
    }
    setErrors(bad);
    if (Object.keys(bad).length) return;
    setBusy(true);
    try {
      await api.put<SpecView>(`/conversations/${conversationId}/spec`, { baseVersion: base.version, fields, locale, source: fromAi ? 'AI' : 'HUMAN' });
      toast.ok(t('saved'));
      onDone();
    } catch (err) {
      if (err instanceof ApiFailure && err.code === 'CONFLICT') { toast.fail(t('changedMeanwhile')); onStale(); }
      else { if (err instanceof ApiFailure && err.fields) setErrors(Object.fromEntries(Object.entries(err.fields).map(([k, v]) => [k.replace(/^fields\./, '').split('.')[0]!, v]))); toast.fail(err); }
    } finally { setBusy(false); }
  };
  return (
    <form ref={form} onSubmit={(e) => void save(e)} className="flex flex-col gap-4">
      {newer && <div role="alert" className="flex flex-col gap-3 rounded-md bg-alert-tint px-4 py-3 text-sm"><p className="font-medium text-alert">{t('newerTitle', { name: newer.createdBy.name })}</p><SpecRows fields={newer.fields} only={theirs} changed={theirs} translations={newer.locale === locale ? undefined : newer.translations[locale]} /><Button size="sm" variant="secondary" className="self-start" onClick={catchUp}>{t('catchUp')}</Button></div>}
      {fromAi && <p className="rounded-md bg-navy-tint px-3 py-2 text-sm">{t('fromChat')}</p>}
      {SPEC_FIELDS.map((f) => {
        if (f === 'targetPrice') return (
          <div key={f} className="grid grid-cols-[1fr_6.5rem] items-start gap-2">
            <Field label={t('fields.targetPrice')} error={errors.targetPrice}><Input name="targetPrice" inputMode="decimal" defaultValue={shownValue('targetPrice', start)} /></Field>
            <Field label={c('currency')}><Select name="currency" defaultValue={start.targetPrice?.currency ?? currency}>{CURRENCIES.map((x) => <option key={x}>{x}</option>)}</Select></Field>
          </div>
        );
        const props = { name: f, defaultValue: shownValue(f, start), placeholder: t.has(`examples.${f}`) ? t(`examples.${f}`) : undefined };
        return <Field key={f} label={t(`fields.${f}`)} error={errors[f]}>{LONG.has(f) ? <Textarea {...props} rows={2} className="min-h-18" /> : <Input {...props} type={f === 'deliverBy' ? 'date' : 'text'} inputMode={f === 'quantity' ? 'numeric' : undefined} />}</Field>;
      })}
      <div className="sticky bottom-0 -mx-5 flex gap-2 border-t bg-white px-5 py-3"><Button type="submit" busy={busy} disabled={!!newer}>{t('save')}</Button><Button variant="quiet" onClick={onDone}>{c('cancel')}</Button></div>
    </form>
  );
}

export function SpecPanel({ conversation: c, draft, onDraftDone }: { conversation: ConversationDetail; draft: SpecFields | null; onDraftDone: () => void }) {
  const t = useTranslations('deals.spec');
  const locale = useLocale() as Locale;
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const spec = c.spec;
  const history = useQuery({ queryKey: ['conversation', c.id, 'spec-history', spec?.version ?? 0], queryFn: ({ signal }) => api.get<SpecView[]>(`/conversations/${c.id}/spec/history`, signal), enabled: showHistory });
  const refresh = () => void client.invalidateQueries({ queryKey: ['conversation', c.id] });
  if (editing || draft) {
    return <SpecForm key={draft ? 'draft' : 'edit'} conversationId={c.id} draft={draft} current={spec} onStale={refresh} onDone={() => { setEditing(false); onDraftDone(); refresh(); }} />;
  }
  if (!spec) return <EmptyState title={t('emptyTitle')} body={t('emptyBody')} action={<Button onClick={() => setEditing(true)}>{t('start')}</Button>} className="px-5 py-6 md:px-5" />;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm text-steel">{t('savedBy', { name: spec.createdBy.name })} <Time value={spec.createdAt} format="full" /></p>
        <Badge>{t('version', { n: spec.version })}</Badge>
      </div>
      <SpecRows fields={spec.fields} translations={spec.locale === locale ? undefined : spec.translations[locale]} />
      <div className="flex gap-2"><Button size="sm" onClick={() => setEditing(true)}>{t('edit')}</Button>{spec.version > 1 && <Button size="sm" variant="quiet" aria-expanded={showHistory} onClick={() => setShowHistory(!showHistory)}>{showHistory ? t('hideHistory') : t('showHistory')}</Button>}</div>
      {showHistory && (history.isPending ? <Skeleton className="h-24" /> : history.error ? <ErrorState error={history.error} onRetry={() => void history.refetch()} /> : (
        <ol className="flex flex-col gap-4 border-t pt-4">
          {history.data.map((v, i, all) => {
            const older = all[i + 1];
            const changed = older ? SPEC_FIELDS.filter((f) => JSON.stringify(v.fields[f]) !== JSON.stringify(older.fields[f])) : SPEC_FIELDS.filter((f) => v.fields[f] !== undefined);
            return <li key={v.id}><p className="mb-2 text-xs text-steel">{t('version', { n: v.version })}, {v.createdBy.name}, <Time value={v.createdAt} format="full" /></p><SpecRows fields={v.fields} only={changed} changed={changed} translations={v.locale === locale ? undefined : v.translations[locale]} /></li>;
          })}
        </ol>
      ))}
    </div>
  );
}
