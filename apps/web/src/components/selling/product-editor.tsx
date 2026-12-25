'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Circle } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { LOCALES, type CategoryNode, type Locale, type ManagedProduct, type ProductStatus } from '@zelo/shared';
import { getPathname, Link } from '@/i18n/routing';
import { ApiFailure, api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/feedback';
import { Badge } from '@/components/ui/misc';
import { Dialog } from '@/components/ui/overlay';
import { formatTime } from '@/components/ui/time';
import { useRowFocus } from '@/components/ui/use-row-focus';
import { useMe, usePreferences } from '@/components/shell/preferences';
import { LeaveGuard } from './leave-guard';
import { ListingAssist } from './listing-assist';
import { newPhoto, PhotoEditor } from './photo-editor';
import { DeliveryEditor, PriceEditor } from './price-editor';
import { blankForm, changedBeyondStock, dropGoneIds, findProblems, fingerprint, fromProduct, fromServer, prune, settleStock, stockMoves, toInput, variantName, type Problems, type ProductForm, type StockMove } from './product-form';
import { ProductStatusBadge } from './product-status';
import { SaveBar, type Said } from './save-bar';
import { useDraft } from './use-draft';
import { useText } from './use-text';
import { useUploads } from './use-uploads';
import { VariantEditor } from './variant-editor';
import { SpecEditor, WordEditor } from './word-editor';

/** Change part of the form. The named fields lose their complaint, because they are being worked on. */
export type Edit = (change: Partial<ProductForm> | ((f: ProductForm) => Partial<ProductForm>), ...fields: string[]) => void;
export interface SectionProps { form: ProductForm; problems: Problems; edit: Edit }

type Answer = 'mine' | 'theirs' | 'stop';
interface Question { kind: 'product' | 'stock'; moves: StockMove[]; answer: (a: Answer) => void }
const NEEDS = [['images', 'photos'], ['title', 'words'], ['description', 'words'], ['categoryId', 'words'], ['sku', 'words'], ['price', 'price']] as const;

export function ProductEditor({ initial, categories }: { initial: ManagedProduct | null; categories: CategoryNode[] }) {
  const t = useTranslations('selling.editor');
  const conflict = useTranslations('selling.conflict');
  const list = useTranslations('selling.list');
  const c = useTranslations('common');
  const locale = useLocale() as Locale;
  const text = useText();
  const toast = useToast();
  const me = useMe();
  const { currency } = usePreferences();
  const client = useQueryClient();
  const root = useRef<HTMLDivElement>(null);
  const [saved, setSaved] = useState<ManagedProduct | null>(initial);
  const [status, setStatus] = useState<ProductStatus | null>(initial?.status ?? null);
  const [form, setForm] = useState<ProductForm>(() => (initial ? fromProduct(initial) : blankForm(currency)));
  const [clean, setClean] = useState(() => fingerprint(form));
  const [problems, setProblems] = useState<Problems>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const [news, setNews] = useState<string | null>(null);
  const [focusFirst, setFocusFirst] = useState(0);
  useRowFocus();
  const uploads = useUploads('PRODUCT', (file) => edit((f) => ({ photos: [...f.photos, newPhoto(file.url, file.isAi)] }), 'images'));

  const edit = useCallback<Edit>((change, ...fields) => {
    setForm((f) => ({ ...f, ...(typeof change === 'function' ? change(f) : change) }));
    if (fields.length) setProblems((p) => { const left = Object.fromEntries(Object.entries(p).filter(([k]) => !fields.some((x) => k === x || k.startsWith(`${x}.`)))); return Object.keys(left).length === Object.keys(p).length ? p : left; });
  }, []);
  const print = useMemo(() => fingerprint(form), [form]);
  const dirty = print !== clean || uploads.active;
  const [said, setSaid] = useState<Said>(null);
  // What was said about a save is over with the next change.
  useEffect(() => { if (dirty && !Object.keys(problems).length) setSaid(null); }, [dirty, print, problems]);
  const draft = useDraft(`product:${me?.org?.id}:${saved?.id ?? 'new'}`, { form, saved, clean }, dirty && !busy);

  // After the marks are drawn, the first one from the top gets the cursor.
  useEffect(() => { if (!focusFirst) return; const first = root.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid="true"]'); first?.focus({ preventScroll: true }); first?.scrollIntoView({ block: 'center' }); }, [focusFirst]);
  // A link to one part of the page arrives before the page is there to scroll to.
  useEffect(() => { if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView(); }, []);
  const complain = (p: Problems) => { setProblems(p); setFocusFirst((n) => n + 1); };

  const load = (p: ManagedProduct) => { const f = fromProduct(p); setSaved(p); setStatus(p.status); setForm(f); setClean(fingerprint(f)); setProblems({}); };
  const ask = (kind: Question['kind'], moves: StockMove[] = []) => new Promise<Answer>((resolve) => setQuestion({ kind, moves, answer: (a) => { setQuestion(null); resolve(a); } }));
  const nameOf = (m: StockMove, f: ProductForm) => { const v = f.variants.find((x) => x.key === m.key)!; return variantName(v, f.colors, locale) || v.sku; };

  /** Stock sold and changes a colleague made while this page was open come first. Null means: do not save. */
  const catchUp = async (f: ProductForm): Promise<{ form: ProductForm; moved: string | null } | null> => {
    if (!saved) return { form: f, moved: null };
    const now = await api.get<ManagedProduct>(`/manage/products/${saved.id}`);
    setStatus(now.status);
    setSaved((x) => x && { ...x, blockReason: now.blockReason });
    if (changedBeyondStock(saved, now)) {
      const a = await ask('product');
      if (a === 'theirs') { load(now); draft.forget(); return null; }
      if (a === 'stop') return null;
      f = dropGoneIds(f, now);
    }
    const moves = stockMoves(f, now);
    if (!moves.length) return { form: f, moved: null };
    const clash = moves.filter((m) => m.touched);
    let keep = false;
    if (clash.length) { const a = await ask('stock', clash); if (a === 'stop') return null; keep = a === 'mine'; }
    const quiet = moves.filter((m) => !m.touched || !keep);
    return { form: settleStock(f, moves, keep), moved: quiet.length ? conflict('moved', { list: quiet.map((m) => conflict('movedItem', { name: nameOf(m, f), was: m.was, now: m.now })).join(locale === 'zh' ? '；' : '; ') }) : null };
  };

  const save = async (publish: boolean, again = false): Promise<void> => {
    const ready = prune(form);
    setForm(ready);
    const found = findProblems(ready, publish || status === 'PUBLISHED');
    if (Object.keys(found).length) { complain(found); setSaid({ tone: 'alert', text: t('fix') }); return; }
    setBusy(publish ? 'publish' : 'save');
    setNews(null);
    setSaid(null);
    try {
      const go = await catchUp(ready);
      if (!go) return;
      const p = saved ? await api.put<ManagedProduct>(`/manage/products/${saved.id}`, toInput(go.form)) : await api.post<ManagedProduct>('/manage/products', toInput(go.form));
      load(p);
      draft.forget();
      setNews(go.moved);
      // The new product has its own address now. The page stays as it is, so nothing jumps.
      if (!saved) window.history.replaceState(null, '', getPathname({ href: `/selling/products/${p.id}`, locale }));
      void client.invalidateQueries({ queryKey: ['selling'] });
      if (!publish) { setSaid({ tone: 'ok', text: p.status === 'PUBLISHED' ? t('savedLive') : p.status === 'DRAFT' ? t('savedDraft') : c('saved') }); return; }
      try { setStatus((await api.post<ManagedProduct>(`/manage/products/${p.id}/status`, { status: 'PUBLISHED' })).status); setSaid({ tone: 'ok', text: t('published') }); } catch (e) {
        if (e instanceof ApiFailure && e.fields) { complain(fromServer(e.fields)); setSaid({ tone: 'alert', text: t('savedNotPublished') }); } else toast.fail(e);
      }
    } catch (e) {
      if (e instanceof ApiFailure && e.code === 'VALIDATION' && e.fields) { complain(fromServer(e.fields)); setSaid({ tone: 'alert', text: t('fix') }); }
      // Something sold in the moment between reading the stock and saving. Reading it again asks about it.
      else if (e instanceof ApiFailure && e.code === 'CONFLICT' && saved && !again) { await save(publish, true); return; }
      else toast.fail(e);
    } finally { setBusy(null); }
  };
  const move = async (to: 'DRAFT' | 'ARCHIVED') => {
    setBusy(to);
    try { setStatus((await api.post<ManagedProduct>(`/manage/products/${saved!.id}/status`, { status: to })).status); setSaid({ tone: 'ok', text: list(`now.${to}`) }); } catch (e) { toast.fail(e); } finally { setBusy(null); void client.invalidateQueries({ queryKey: ['selling'] }); }
  };

  const missing = findProblems(prune(form), true);
  const lacks = (k: (typeof NEEDS)[number][0]) => (k === 'price' ? !!missing.retailPrice || Object.keys(missing).some((x) => x.startsWith('priceTiers')) : k === 'description' ? !!missing.description || !!missing.title : !!missing[k]);
  const ready = NEEDS.every(([k]) => !lacks(k));
  const oneLanguage = LOCALES.find((l) => !form.title[l].trim() && LOCALES.some((o) => o !== l && form.title[o].trim()));
  const department = categories.find((x) => x.id === form.categoryId || x.children.some((y) => y.id === form.categoryId))?.slug ?? null;
  const props: SectionProps = { form, problems, edit };
  const blocked = status === 'BLOCKED';
  const live = status === 'PUBLISHED';

  return (
    <div ref={root} className="shell pt-8 [&_:is(input,select,textarea,button)]:scroll-mt-36 [&_:is(input,select,textarea,button)]:scroll-mb-24">
      <LeaveGuard active={dirty} onLeave={draft.forget} />
      <Link href="/selling/products" className="inline-flex min-h-10 items-center text-sm font-medium text-navy underline-offset-4 hover:underline">{t('back')}</Link>
      <div className="mt-1 mb-8 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 max-w-3xl">
          <h1 className="text-2xl break-words">{saved ? text(saved.title) || t('untitled') : t('newTitle')}</h1>
          {saved ? <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-steel">{status && <ProductStatusBadge status={status} />}{me?.isDemo && <Badge>{c('demo')}</Badge>}<span className="data">{saved.sku}</span></p> : <p className="mt-2 text-steel">{t('newBody')}</p>}
        </div>
        {saved && (
          <div className="-mx-1 flex flex-wrap gap-1">
            {live && <Button asChild variant="quiet" size="sm" className="h-10"><Link href={`/product/${saved.slug}`}>{list('view')}</Link></Button>}
            {(live || status === 'ARCHIVED') && <Button variant="quiet" size="sm" className="h-10" busy={busy === 'DRAFT'} disabled={!!busy && busy !== 'DRAFT'} onClick={() => void move('DRAFT')}>{live ? list('unpublish') : list('restore')}</Button>}
            {(live || status === 'DRAFT') && <Button variant="quiet" size="sm" className="h-10" busy={busy === 'ARCHIVED'} disabled={!!busy && busy !== 'ARCHIVED'} onClick={() => void move('ARCHIVED')}>{list('archive')}</Button>}
          </div>
        )}
      </div>

      {blocked && <div role="alert" className="mb-8 rounded-lg bg-alert-tint px-5 py-4"><p className="font-semibold text-alert">{t('blockedTitle')}</p><p className="mt-1 max-w-prose text-sm">{t('blockedBody')}</p>{saved?.blockReason && <blockquote className="mt-3 max-w-prose border-l-2 border-alert pl-3 text-sm break-words whitespace-pre-wrap">{saved.blockReason}</blockquote>}</div>}
      {draft.found && (
        <div role="status" className="mb-8 flex flex-wrap items-center justify-between gap-4 rounded-lg bg-navy-tint px-5 py-4">
          <div><p className="font-semibold">{t('restoreTitle', { time: formatTime(draft.found.at, 'full', locale) })}</p><p className="text-sm">{t('restoreBody')}</p></div>
          <div className="flex gap-2"><Button size="sm" className="h-10" onClick={() => { const v = draft.found!.value; draft.forget(); setForm(v.form); setSaved((s) => v.saved ?? s); setClean(v.clean); setProblems({}); }}>{t('restore')}</Button><Button size="sm" variant="quiet" className="h-10" onClick={draft.forget}>{t('discard')}</Button></div>
        </div>
      )}

      <div className="grid gap-x-14 lg:grid-cols-[minmax(0,1fr)_16rem]">
        {/* Saving puts the stored product in the form, so nothing may be typed until it is there. */}
        <div className="min-w-0" inert={busy === 'save' || busy === 'publish'}>
          <PhotoEditor {...props} uploads={uploads} />
          <WordEditor {...props} categories={categories}><ListingAssist form={form} edit={edit} startOpen={!initial} /></WordEditor>
          <SpecEditor {...props} />
          <VariantEditor {...props} department={department} news={news} />
          <PriceEditor {...props} />
          <DeliveryEditor {...props} />
        </div>
        <aside className="order-last lg:order-none">
          <div className="border-t pt-6 text-sm lg:sticky lg:top-36 lg:border-t-0 lg:pt-0">
            <h2 className="text-base">{live ? t('readyLive') : ready ? t('readyDone') : t('ready')}</h2>
            <ul className="mt-2">{NEEDS.map(([k, anchor]) => { const no = lacks(k); return <li key={k}><a href={`#${anchor}`} className="group flex min-h-10 items-center gap-2.5 lg:min-h-8">{no ? <Circle className="size-4 shrink-0 text-line-strong" aria-hidden /> : <Check className="size-4 shrink-0 text-ok" aria-hidden />}<span className={cn('group-hover:underline', !no && 'text-steel')}>{t(`needs.${k}`)}</span><span className="sr-only">{no ? c('no') : c('yes')}</span></a></li>; })}</ul>
            {oneLanguage && <p className="mt-3 border-t pt-3 text-steel">{t('missingLanguage', { language: c(`languageNames.${oneLanguage}`), other: c(`languageNames.${LOCALES.find((l) => l !== oneLanguage)!}`) })}</p>}
          </div>
        </aside>
      </div>

      <SaveBar said={said} dirty={dirty} state={<>{dirty ? t('unsaved') : saved ? t('allSaved') : t('notSavedYet')}{live && dirty && <span className="hidden sm:inline">. {t('liveNote')}</span>}</>}>
        <Button variant={live || blocked ? 'primary' : 'secondary'} busy={busy === 'save'} disabled={(!!busy && busy !== 'save') || uploads.active} onClick={() => void save(false)}>{!saved || status === 'DRAFT' ? t('saveDraft') : c('save')}</Button>
        {!live && !blocked && <Button busy={busy === 'publish'} disabled={(!!busy && busy !== 'publish') || uploads.active} onClick={() => void save(true)}>{dirty && saved ? t('saveFirst') : t('publish')}</Button>}
      </SaveBar>

      <Dialog open={question?.kind === 'product'} onOpenChange={(o) => !o && question?.answer('stop')} title={conflict('title')} footer={<><Button variant="secondary" onClick={() => question?.answer('theirs')}>{conflict('theirs')}</Button><Button onClick={() => question?.answer('mine')}>{conflict('mine')}</Button></>}><p>{conflict('product')}</p></Dialog>
      <Dialog open={question?.kind === 'stock'} onOpenChange={(o) => !o && question?.answer('stop')} title={conflict('stockTitle')} description={conflict('stockBody')} footer={<><Button variant="secondary" onClick={() => question?.answer('theirs')}>{conflict('useNow')}</Button><Button onClick={() => question?.answer('mine')}>{conflict('useMine')}</Button></>}>
        <table className="data w-full text-sm">
          <thead><tr className="border-b text-left text-steel"><th className="py-2 font-normal">{conflict('variant')}</th>{(['was', 'now', 'typed'] as const).map((k) => <th key={k} className="py-2 pl-3 text-right font-normal">{conflict(k)}</th>)}</tr></thead>
          <tbody>{question?.moves.map((m) => <tr key={m.key} className="border-b"><td className="py-2">{nameOf(m, form)}</td><td className="py-2 pl-3 text-right text-steel">{m.was}</td><td className="py-2 pl-3 text-right font-medium">{m.now}</td><td className="py-2 pl-3 text-right">{m.typed}</td></tr>)}</tbody>
        </table>
      </Dialog>
    </div>
  );
}
