'use client';
import { useState, type FormEvent } from 'react';
import { Check, ImagePlus, LoaderCircle, Upload, X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import type { ConversationDetail, DesignVersionView, DesignView, FileView, Locale } from '@zelo/shared';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { uploadTo } from '@/lib/upload';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { EmptyState, useToast } from '@/components/ui/feedback';
import { AiMark, Badge } from '@/components/ui/misc';
import { Dialog } from '@/components/ui/overlay';
import { Time } from '@/components/ui/time';
import { usePreferences } from '@/components/shell/preferences';

/** Either describe it and let AI draw a concept, or share a drawing of your own. */
function DesignForm({ conversationId, base, onDone }: { conversationId: string; base: { design: DesignView; version: DesignVersionView } | null; onDone: () => void }) {
  const t = useTranslations('deals.design');
  const c = useTranslations('common');
  const locale = useLocale() as Locale;
  const { config } = usePreferences();
  const toast = useToast();
  const [own, setOwn] = useState<FileView | null>(null);
  const [refs, setRefs] = useState<FileView[]>([]);
  const [busy, setBusy] = useState<'send' | 'file' | null>(null);
  const add = async (files: FileList | null, as: 'own' | 'ref') => {
    if (!files?.length) return;
    setBusy('file');
    try {
      const done = await Promise.all([...files].slice(0, as === 'own' ? 1 : 4 - refs.length).map((f) => uploadTo(`/conversations/${conversationId}/files`, f)));
      if (as === 'own') setOwn(done[0]!); else setRefs((r) => [...r, ...done]);
    } catch (e) { toast.fail(e); } finally { setBusy(null); }
  };
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const body = { instructions: String(data.get('instructions') ?? '').trim(), locale, referenceFileIds: refs.map((f) => f.id), uploadedFileId: own?.id };
    setBusy('send');
    try {
      if (base) await api.post(`/designs/${base.design.id}/versions`, { ...body, baseVersionId: base.version.id });
      else await api.post(`/conversations/${conversationId}/designs`, { ...body, title: String(data.get('title') ?? '').trim() });
      onDone();
    } catch (err) { toast.fail(err); } finally { setBusy(null); }
  };
  const pick = 'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-line-strong px-4 font-medium hover:border-navy hover:bg-mist has-focus-visible:outline-2 has-focus-visible:outline-navy';
  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
      {!base && <Field label={t('title')}><Input name="title" required maxLength={120} placeholder={t('titleExample')} /></Field>}
      <Field label={base ? t('changeWhat') : t('describe')} optional={own ? c('optional') : undefined} hint={own || !config.ai.images ? undefined : t('describeHint')}><Textarea name="instructions" required={!own} minLength={own ? undefined : 3} maxLength={2000} rows={4} placeholder={base ? t('changeExample') : t('describeExample')} /></Field>
      <div className="flex flex-wrap items-center gap-2">
        <label className={pick}><Upload className="size-4.5" aria-hidden />{own ? t('replaceOwn') : t('uploadOwn')}<input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => void add(e.target.files, 'own')} /></label>
        {!own && config.ai.images && refs.length < 4 && <label className={pick}><ImagePlus className="size-4.5" aria-hidden />{t('addReference')}<input type="file" multiple accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => void add(e.target.files, 'ref')} /></label>}
        {busy === 'file' && <LoaderCircle className="size-5 animate-spin" aria-label={c('loading')} />}
      </div>
      {(own || refs.length > 0) && <ul className="flex flex-wrap gap-2">{(own ? [own] : refs).map((f) => <li key={f.id} className="relative"><img src={f.url} alt={f.name} className="size-20 rounded-md border object-cover" />{f.isAi && <AiMark />}<button type="button" aria-label={t('removeFile', { name: f.name })} onClick={() => (own ? setOwn(null) : setRefs((r) => r.filter((x) => x.id !== f.id)))} className="absolute -top-2 -right-2 grid size-7 place-items-center rounded-full bg-ink text-white"><X className="size-4" aria-hidden /></button></li>)}</ul>}
      {!own && <p className="text-sm text-steel">{config.ai.images ? t('aiNotice') : t('aiOff')}</p>}
      <Button type="submit" className="self-start" busy={busy === 'send'} disabled={busy === 'file' || (!own && !config.ai.images)}>{own ? t('share') : base ? t('drawChange') : t('draw')}</Button>
    </form>
  );
}

function Picture({ v, title, className }: { v: DesignVersionView; title: string; className?: string }) {
  const t = useTranslations('deals.design');
  if (v.file) return <a href={v.file.url} target="_blank" rel="noopener noreferrer" className={cn('relative block overflow-hidden rounded-md bg-mist', className)}><img src={v.file.url} alt={`${title}, ${t('version', { n: v.version })}`} className="aspect-square w-full object-cover" />{(v.source === 'AI' || v.file.isAi) && <Badge className="absolute bottom-2 left-2 bg-white">{t('concept')}</Badge>}</a>;
  return <div className={cn('grid aspect-square place-items-center rounded-md bg-mist p-4 text-center text-sm text-steel', className)}>{v.status === 'GENERATING' ? <span className="flex flex-col items-center gap-2" role="status"><LoaderCircle className="size-6 animate-spin" aria-hidden />{t('drawing')}</span> : <span className="text-alert">{t('failed')}</span>}</div>;
}

function OneDesign({ design: d, side, conversationId, onChanged }: { design: DesignView; side: 'BUYER' | 'SUPPLIER'; conversationId: string; onChanged: () => void }) {
  const t = useTranslations('deals.design');
  const locale = useLocale() as Locale;
  const toast = useToast();
  const versions = [...d.versions].sort((a, b) => b.version - a.version);
  const [picked, setPicked] = useState<string | null>(null);
  const [compare, setCompare] = useState(false);
  // The version the form started from. A newer one can arrive while somebody is typing.
  const [changing, setChanging] = useState<DesignVersionView | null>(null);
  const [busy, setBusy] = useState(false);
  const v = versions.find((x) => x.id === picked) ?? versions[0]!;
  const base = versions.find((x) => x.id === v.baseVersionId);
  const act = async (call: () => Promise<unknown>) => { setBusy(true); try { await call(); } catch (e) { toast.fail(e); } finally { setBusy(false); onChanged(); } };
  const approvedByMe = v.approvedBy.includes(side);
  const other = side === 'BUYER' ? 'SUPPLIER' : 'BUYER';
  const translated = v.locale !== locale ? v.instructionTranslations[locale] : undefined;
  return (
    <section>
      <div className="mb-3 flex items-start justify-between gap-3"><h3 className="text-base">{d.title}</h3>{d.agreedVersionId === v.id ? <Badge tone="ok">{t('agreed')}</Badge> : <Badge>{t('version', { n: v.version })}</Badge>}</div>
      {compare && base ? <div className="grid grid-cols-2 gap-2"><figure><Picture v={base} title={d.title} /><figcaption className="mt-1 text-xs text-steel">{t('version', { n: base.version })}</figcaption></figure><figure><Picture v={v} title={d.title} /><figcaption className="mt-1 text-xs text-steel">{t('version', { n: v.version })}</figcaption></figure></div> : <Picture v={v} title={d.title} />}
      {versions.length > 1 && <div className="mt-2 flex gap-2 overflow-x-auto p-0.5" role="group" aria-label={t('versions')}>{versions.map((x) => <button key={x.id} onClick={() => setPicked(x.id)} aria-pressed={x.id === v.id} aria-label={t('version', { n: x.version })} className="relative size-14 shrink-0 overflow-hidden rounded-md border bg-mist text-xs font-medium aria-pressed:outline-2 aria-pressed:outline-navy">{x.file ? <><img src={x.file.url} alt="" className="size-full object-cover" />{(x.source === 'AI' || x.file.isAi) && <AiMark />}</> : x.version}{x.id === d.agreedVersionId && <Check className="absolute right-0.5 bottom-0.5 size-4 rounded-full bg-ok p-0.5 text-white" aria-hidden />}</button>)}</div>}
      <p className="mt-3 text-xs text-steel">{v.automatic ? t('autoDrawn') : t(v.source === 'AI' ? 'askedBy' : 'sharedBy', { name: v.createdBy.name })} <Time value={v.createdAt} format="full" /></p>
      {v.instructions && <div className="mt-1 text-sm"><p className="whitespace-pre-wrap">{translated ?? v.instructions}</p>{translated && <p className="mt-0.5 text-xs whitespace-pre-wrap text-steel">{v.instructions}</p>}</div>}
      {v.status === 'READY' && <ul className="mt-3 flex flex-col gap-1 text-sm">{([side, other] as const).map((s) => <li key={s} className={cn('flex items-center gap-2', v.approvedBy.includes(s) ? 'text-ok' : 'text-steel')}><Check className={cn('size-4', !v.approvedBy.includes(s) && 'opacity-30')} aria-hidden />{v.approvedBy.includes(s) ? t(s === side ? 'youApproved' : 'theyApproved') : t(s === side ? 'youNotYet' : 'theyNotYet')}</li>)}</ul>}
      <div className="mt-4 flex flex-wrap gap-2">
        {v.status === 'READY' && !approvedByMe && <Button size="sm" busy={busy} onClick={() => void act(() => api.post(`/design-versions/${v.id}/approve`))}>{t('approve')}</Button>}
        {v.status === 'READY' && <Button size="sm" variant="secondary" onClick={() => setChanging(v)}>{t('change')}</Button>}
        {approvedByMe && <Button size="sm" variant="quiet" busy={busy} onClick={() => void act(() => api.delete(`/design-versions/${v.id}/approve`))}>{t('unapprove')}</Button>}
        {v.status === 'FAILED' && <Button size="sm" busy={busy} onClick={() => void act(() => api.post(`/design-versions/${v.id}/retry`))}>{t('retry')}</Button>}
        {base && <Button size="sm" variant="quiet" aria-pressed={compare} onClick={() => setCompare(!compare)}>{compare ? t('stopCompare') : t('compare')}</Button>}
      </div>
      <Dialog open={changing !== null} onOpenChange={(open) => { if (!open) setChanging(null); }} title={t('changeTitle')} description={t('changeBody', { n: (changing ?? v).version })}><DesignForm conversationId={conversationId} base={{ design: d, version: changing ?? v }} onDone={() => { setChanging(null); setPicked(null); onChanged(); }} /></Dialog>
    </section>
  );
}

export function DesignPanel({ conversation: c, focusId }: { conversation: ConversationDetail; focusId?: string }) {
  const t = useTranslations('deals.design');
  const client = useQueryClient();
  const [making, setMaking] = useState(false);
  const refresh = () => void client.invalidateQueries({ queryKey: ['conversation', c.id] });
  const list = [...c.designs].sort((a, b) => Number(b.id === focusId) - Number(a.id === focusId));
  return (
    <div className="flex flex-col gap-8">
      {c.autoPictures !== 'OFF' && <p role="status" className="rounded-md bg-mist px-4 py-3 text-sm">{t(c.autoPictures === 'ON' ? 'autoOn' : 'autoPaused')}</p>}
      {list.length > 0 ? <Button size="sm" variant="secondary" className="self-start" onClick={() => setMaking(true)}>{t('new')}</Button> : <EmptyState title={t('emptyTitle')} body={t('emptyBody')} action={<Button onClick={() => setMaking(true)}>{t('new')}</Button>} className="px-5 py-6 md:px-5" />}
      {list.map((d) => <OneDesign key={d.id} design={d} side={c.mySide} conversationId={c.id} onChanged={refresh} />)}
      <Dialog open={making} onOpenChange={setMaking} title={t('newTitle')} description={t('newBody')}><DesignForm conversationId={c.id} base={null} onDone={() => { setMaking(false); refresh(); }} /></Dialog>
    </div>
  );
}
