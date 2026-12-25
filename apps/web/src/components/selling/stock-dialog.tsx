'use client';
import { useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { pickText, type Locale, type ManagedProduct, type ManagedProductRow } from '@zelo/shared';
import { api } from '@/lib/api';
import { toCount } from '@/lib/parse';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { ErrorState, Skeleton, useToast } from '@/components/ui/feedback';
import { Dialog } from '@/components/ui/overlay';

type Variant = ManagedProduct['variants'][number];

/** Counts for one product. Reads the latest numbers first and again before saving, so a sale in between is seen. */
export function StockDialog({ open, product, onClose, onSaved }: { open: boolean; product: ManagedProductRow; onClose: () => void; onSaved: () => void }) {
  const t = useTranslations('selling.stock');
  const e = useTranslations('selling.errors');
  const c = useTranslations('common');
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const toast = useToast();
  const form = useRef<HTMLFormElement>(null);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [seen, setSeen] = useState<Record<string, number>>({});
  const [moved, setMoved] = useState<Record<string, number>>({});
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const read = () => api.get<ManagedProduct>(`/manage/products/${product.id}`);
  const q = useQuery({ queryKey: ['selling', 'stock', product.id], queryFn: read, enabled: open, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });
  const nameOf = (v: Variant) => [pickText(v.options.color, locale), v.options.size].filter(Boolean).join(', ') || t('single');
  const variants = q.data?.variants ?? [];
  const before = (v: Variant) => seen[v.id!] ?? v.stock;
  const bad = (v: Variant) => { const n = typed[v.id!]; return n !== undefined && (toCount(n) === null || toCount(n)! > 10_000_000); };

  const save = async (ev: FormEvent) => {
    ev.preventDefault();
    setTried(true);
    const broken = variants.find(bad);
    if (broken) { form.current?.querySelector<HTMLElement>(`[name="${broken.id}"]`)?.focus(); return; }
    const changed = variants.filter((v) => typed[v.id!] !== undefined && toCount(typed[v.id!]!) !== before(v));
    if (!changed.length) { toast.ok(t('none')); onClose(); return; }
    setBusy(true);
    try {
      const now = new Map((await read()).variants.map((v) => [v.id, v.stock]));
      const surprises = changed.filter((v) => now.has(v.id) && now.get(v.id) !== before(v) && now.get(v.id) !== toCount(typed[v.id!]!));
      if (surprises.length) {
        const latest = Object.fromEntries(surprises.map((v) => [v.id!, now.get(v.id)!]));
        setSeen((s) => ({ ...s, ...latest }));
        setMoved(latest);
        return;
      }
      for (const v of changed) await api.patch(`/manage/variants/${v.id}`, { stock: toCount(typed[v.id!]!) });
      toast.ok(t('saved'));
      onSaved();
      onClose();
    } catch (err) {
      // The refetch below must not become the new starting point unseen: what the person was shown stays the measure.
      setSeen((s) => ({ ...Object.fromEntries(variants.map((v) => [v.id!, v.stock])), ...s }));
      toast.fail(err);
      onSaved();
    } finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()} title={t('title')} description={`${pickText(product.title, locale) || product.sku}. ${t('body')}`} footer={<><Button variant="quiet" onClick={onClose}>{c('cancel')}</Button><Button type="submit" form="stock-form" busy={busy} disabled={!q.data}>{t('save')}</Button></>}>
      {q.isError ? <ErrorState error={q.error} onRetry={() => void q.refetch()} /> : !q.data ? <div role="status" aria-label={c('loading')} className="flex flex-col gap-3"><Skeleton className="h-11" /><Skeleton className="h-11" /><Skeleton className="h-11" /></div> : (
        <form id="stock-form" ref={form} onSubmit={(ev) => void save(ev)} noValidate>
          <ul className="divide-y border-y">
            {variants.map((v) => (
              <li key={v.id} className="py-2.5">
                <Field className="grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-x-4 [&>p]:col-span-2" label={<span className="flex flex-wrap items-center gap-x-2">{v.options.color?.hex && <span aria-hidden className="size-4 rounded-full border border-line-strong" style={{ background: v.options.color.hex }} />}<span>{nameOf(v)}</span><span className="data font-normal text-steel">{v.sku}</span></span>} error={tried && bad(v) ? e('stockBad') : null} hint={moved[v.id!] !== undefined ? <span className="font-medium text-ink">{t('moved', { count: moved[v.id!]! })}</span> : undefined}>
                  <Input name={v.id} inputMode="numeric" className="data text-right" value={typed[v.id!] ?? String(v.stock)} onChange={(ev) => setTyped((s) => ({ ...s, [v.id!]: ev.target.value }))} onFocus={(ev) => ev.target.select()} placeholder={format.number(v.stock)} />
                </Field>
              </li>
            ))}
          </ul>
        </form>
      )}
    </Dialog>
  );
}
