'use client';
import { useState, type FormEvent, type ReactNode } from 'react';
import { ChevronDown, LoaderCircle, PenLine, TriangleAlert } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { LOCALES, LOCALE_META, type ListingAssistResult, type Locale } from '@zelo/shared';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { readerFirst } from '@/lib/locales';
import { Button } from '@/components/ui/button';
import { ErrorState, useToast } from '@/components/ui/feedback';
import { Field, Textarea } from '@/components/ui/field';
import { T } from '@/components/ui/misc';
import { usePreferences } from '@/components/shell/preferences';
import { mergeTags, sameSpec, takeSpec, type ProductForm } from './product-form';
import type { SectionProps } from './product-editor';

type Part = { field: 'title' | 'description'; locale: Locale };
const PARTS: Part[] = (['title', 'description'] as const).flatMap((field) => LOCALES.map((locale) => ({ field, locale })));
const id = (p: Part) => `${p.field}.${p.locale}`;

/** Turns rough notes into a draft and lays it beside what is already there. Each part is taken by its own click and can be put back. */
export function ListingAssist({ form: f, edit, startOpen }: Pick<SectionProps, 'form' | 'edit'> & { startOpen: boolean }) {
  const t = useTranslations('selling.assist');
  const names = useTranslations('common');
  const order = readerFirst(useLocale());
  const parts = [...PARTS].sort((a, b) => Number(a.field === 'description') - Number(b.field === 'description') || order.indexOf(a.locale) - order.indexOf(b.locale));
  const toast = useToast();
  const { config } = usePreferences();
  const [open, setOpen] = useState(startOpen);
  const [notes, setNotes] = useState('');
  const [short, setShort] = useState(false);
  const [state, setState] = useState<{ busy: boolean; draft: ListingAssistResult | null; error: unknown }>({ busy: false, draft: null, error: null });
  // What each part said before it was replaced, so it can come back.
  const [before, setBefore] = useState<Record<string, { text: string; marked: boolean }>>({});
  const d = state.draft;

  const run = async (e?: FormEvent) => {
    e?.preventDefault();
    if (notes.trim().length < 10) { setShort(true); return; }
    setState({ busy: true, draft: null, error: null });
    setBefore({});
    const filled = (x: Record<Locale, string>) => Object.fromEntries(LOCALES.map((l) => [l, x[l].trim()] as const).filter(([, v]) => v));
    try { setState({ busy: false, error: null, draft: await api.post<ListingAssistResult>('/manage/products/assist', { notes: notes.trim(), categoryId: f.categoryId || undefined, title: filled(f.title), description: filled(f.description) }) }); } catch (error) { setState({ busy: false, draft: null, error }); }
  };
  const taking = (x: ProductForm, parts: Part[]): Partial<ProductForm> => {
    const [title, description] = [{ ...x.title }, { ...x.description }];
    for (const p of parts) (p.field === 'title' ? title : description)[p.locale] = d![p.field][p.locale]!;
    // Buyers are told which languages were machine-written.
    return { title, description, aiTranslated: [...new Set([...x.aiTranslated, ...parts.map((p) => p.locale)])] };
  };
  const remember = (parts: Part[]) => setBefore((b) => ({ ...b, ...Object.fromEntries(parts.map((p) => [id(p), { text: f[p.field][p.locale], marked: f.aiTranslated.includes(p.locale) }])) }));
  const take = (p: Part) => { remember([p]); edit((x) => taking(x, [p]), 'title', 'description'); };
  const putBack = (p: Part) => {
    const was = before[id(p)]!;
    const other = before[id({ ...p, field: p.field === 'title' ? 'description' : 'title' })];
    setBefore(({ [id(p)]: _gone, ...rest }) => rest);
    edit((x) => ({ [p.field]: { ...x[p.field], [p.locale]: was.text }, ...(was.marked || other ? {} : { aiTranslated: x.aiTranslated.filter((l) => l !== p.locale) }) }), 'title', 'description');
  };
  const fillEmpty = () => {
    const parts = PARTS.filter((p) => !f[p.field][p.locale].trim() && d![p.field][p.locale]);
    const specs = d!.specs.filter((r) => !f.specs.some((s) => sameSpec(s, r)));
    const tags = f.tags.length ? 0 : d!.tags.length;
    remember(parts);
    edit((x) => ({ ...taking(x, parts), specs: specs.reduce(takeSpec, x.specs), ...(tags ? { tags: mergeTags(x.tags, d!.tags) } : {}) }), 'title', 'description', 'specs');
    toast.ok(t('filled', { count: parts.length + specs.length + (tags ? 1 : 0) }));
  };
  const newTags = d ? mergeTags(f.tags, d.tags).length > f.tags.length : false;
  const nothing = d && !PARTS.some((p) => d[p.field][p.locale]) && !d.specs.length;

  return (
    <div className="mb-8 rounded-lg border border-navy/25 bg-white">
      <button aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-start gap-3 rounded-lg px-4 py-3.5 text-left hover:bg-mist md:px-5">
        <PenLine className="mt-1 size-5 shrink-0 text-navy" aria-hidden />
        <span className="flex-1"><span className="block font-semibold">{t('title')}</span><span className="block text-sm text-steel">{t('body')}</span></span>
        <ChevronDown className={cn('mt-1 size-5 shrink-0 text-steel transition-transform', open && 'rotate-180')} aria-hidden />
      </button>
      {open && (
        <div className="border-t px-4 py-4 md:px-5">
          {!config.ai.text ? <p className="text-sm">{t('off')}</p> : (
            <form onSubmit={(e) => void run(e)} className="flex flex-col gap-3">
              <Field label={t('notes')} error={short ? t('short') : null}><Textarea value={notes} rows={4} maxLength={4000} placeholder={t('example')} onChange={(e) => { setNotes(e.target.value); setShort(false); }} /></Field>
              <Button type="submit" size="sm" className="h-10 self-start" variant={d ? 'secondary' : 'primary'} busy={state.busy}>{d ? t('again') : t('draft')}</Button>
            </form>
          )}
          <div aria-live="polite" className="empty:hidden">
            {state.busy && <p className="mt-4 flex items-center gap-2 text-sm text-steel"><LoaderCircle className="size-4 animate-spin" aria-hidden />{t('working')}</p>}
            {state.error ? <div className="mt-4"><ErrorState error={state.error} onRetry={() => void run()} /></div> : null}
            {nothing && <p className="mt-4 text-sm">{t('nothing')}</p>}
          </div>
          {d && (
            <div className="mt-6">
              {d.warnings.length > 0 && <div className="mb-5 rounded-md bg-alert-tint px-4 py-3 text-sm"><p className="mb-1 flex items-center gap-2 font-semibold text-alert"><TriangleAlert className="size-4" aria-hidden />{t('warnings')}</p><ul className="list-disc space-y-1 pl-5">{d.warnings.map((w) => <li key={w}>{w}</li>)}</ul></div>}
              {!nothing && (
                <>
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-3"><p className="max-w-prose text-sm text-steel">{t('check')}</p><Button size="sm" variant="secondary" className="h-10" onClick={fillEmpty}>{t('fillEmpty')}</Button></div>
                  <ul className="divide-y">
                    {parts.filter((p) => d[p.field][p.locale]).map((p) => {
                      const mine = f[p.field][p.locale];
                      const draft = d[p.field][p.locale]!;
                      const label = t(p.field === 'title' ? 'titleIn' : 'descriptionIn', { language: names(`languageNames.${p.locale}`) });
                      const same = mine.trim() === draft.trim();
                      return (
                        <Compare key={id(p)} label={label} lang={LOCALE_META[p.locale].bcp47} mine={mine} draft={draft}
                          action={same && before[id(p)] ? <><span className="text-sm text-steel">{t('taken')}</span><Button size="sm" variant="quiet" className="h-10" aria-label={`${t('undo')}: ${label}`} onClick={() => putBack(p)}>{t('undo')}</Button></>
                            : same ? <span className="text-sm text-steel">{t('same')}</span>
                              : <Button size="sm" variant="secondary" className="h-10" aria-label={`${mine.trim() ? t('replace') : t('take')}: ${label}`} onClick={() => take(p)}>{mine.trim() ? t('replace') : t('take')}</Button>} />
                      );
                    })}
                  </ul>
                  {d.specs.length > 0 && (
                    <div className="border-t py-4">
                      <h3 className="mb-2 text-sm">{t('specs')}</h3>
                      <ul className="divide-y border-y text-sm">
                        {d.specs.map((r, i) => {
                          const mine = f.specs.find((s) => sameSpec(s, r));
                          const same = !!mine && LOCALES.every((l) => mine.value[l].trim() === (r.value[l] ?? '').trim());
                          return (
                            <li key={i} className="flex flex-wrap items-center justify-between gap-x-4 py-1.5">
                              <span className="min-w-0 flex-1 basis-56"><span className="text-steel"><T text={r.label} />:</span> {LOCALES.map((l) => r.value[l]).filter(Boolean).join(' / ')}{mine && !same && <span className="block text-xs text-steel">{t('yours')}: {LOCALES.map((l) => mine.value[l]).filter(Boolean).join(' / ') || t('empty')}</span>}</span>
                              {same ? <span className="flex min-h-10 items-center text-steel">{t('added')}</span> : <Button size="sm" variant="quiet" className="h-10" onClick={() => edit((x) => ({ specs: takeSpec(x.specs, r) }), 'specs')}>{mine ? t('replace') : t('addOne')}</Button>}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                  {d.tags.length > 0 && <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t pt-4 text-sm"><p className="min-w-0 flex-1 basis-56"><span className="font-semibold">{t('tags')}:</span> {d.tags.join(', ')}</p>{newTags ? <Button size="sm" variant="quiet" className="h-10" onClick={() => edit((x) => ({ tags: mergeTags(x.tags, d.tags) }))}>{t('addOne')}</Button> : <span className="text-steel">{t('added')}</span>}</div>}
                </>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Compare({ label, lang, mine, draft, action }: { label: string; lang: string; mine: string; draft: string; action: ReactNode }) {
  const t = useTranslations('selling.assist');
  return (
    <li className="py-4">
      <div className="mb-2 flex min-h-10 flex-wrap items-center justify-between gap-x-3"><h3 className="text-sm">{label}</h3><span className="flex items-center gap-1">{action}</span></div>
      <div className="grid gap-x-6 gap-y-3 text-sm md:grid-cols-2">
        <div><p className="mb-1 text-xs text-steel">{t('yours')}</p>{mine.trim() ? <p lang={lang} className="whitespace-pre-wrap text-steel">{mine}</p> : <p className="text-steel">{t('empty')}</p>}</div>
        <div><p className="mb-1 text-xs text-steel">{t('draftCol')}</p><p lang={lang} className="whitespace-pre-wrap">{draft}</p></div>
      </div>
    </li>
  );
}
