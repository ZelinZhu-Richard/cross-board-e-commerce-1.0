'use client';
import { useState } from 'react';
import { ArrowLeft, ArrowRight, LoaderCircle, PencilLine, Trash2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { LOCALE_META, type Locale } from '@zelo/shared';
import { cn } from '@/lib/cn';
import { readerFirst } from '@/lib/locales';
import { Button, IconButton } from '@/components/ui/button';
import { Checkbox, Field, Input } from '@/components/ui/field';
import { Badge } from '@/components/ui/misc';
import { Dialog } from '@/components/ui/overlay';
import { Section, Trouble } from './form-parts';
import { both, MAX_PHOTOS, rowKey, type PhotoRow } from './product-form';
import type { SectionProps } from './product-editor';
import { DropArea, PickButton, UploadStatus } from './upload-parts';
import type { Uploads } from './use-uploads';

export const newPhoto = (url: string, isAi: boolean): PhotoRow => ({ key: rowKey(), url, alt: both(), isAi, aiFixed: isAi, credit: '' });
const move = <X,>(list: X[], from: number, to: number) => { const out = [...list]; out.splice(to, 0, ...out.splice(from, 1)); return out; };

export function PhotoEditor({ form: f, problems, edit, uploads }: SectionProps & { uploads: Uploads }) {
  const t = useTranslations('selling.photos');
  const c = useTranslations('common');
  const err = useTranslations('selling.errors');
  const locale = useLocale() as Locale;
  const [open, setOpen] = useState<string | null>(null);
  const [dragged, setDragged] = useState<number | null>(null);
  const [skipped, setSkipped] = useState(0);
  const [said, setSaid] = useState('');
  const waiting = uploads.items.filter((u) => u.state !== 'failed');
  const room = MAX_PHOTOS - f.photos.length - waiting.length;
  const add = (files: File[]) => { setSkipped(Math.max(0, files.length - room)); uploads.add(files.slice(0, Math.max(0, room))); };
  const put = (from: number, to: number) => { edit((x) => ({ photos: move(x.photos, from, to) }), 'images'); setSaid(t('moved', { n: to + 1 })); };
  const change = (key: string, patch: Partial<PhotoRow>) => edit((x) => ({ photos: x.photos.map((p) => (p.key === key ? { ...p, ...patch } : p)) }));
  const shown = f.photos.findIndex((p) => p.key === open);
  const photo = f.photos[shown];
  const tile = 'relative flex min-w-0 flex-col overflow-hidden rounded-md border bg-white';
  const wide = (i: number) => i === 0 && 'col-span-2 row-span-2';
  return (
    <Section id="photos" title={t('title')} body={t('body', { max: MAX_PHOTOS })}>
      <DropArea onFiles={add} disabled={room <= 0}>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {f.photos.map((p, i) => (
            <li key={p.key} draggable onDragStart={(e) => { setDragged(i); e.dataTransfer.effectAllowed = 'move'; }} onDragEnd={() => setDragged(null)} onDragOver={(e) => { if (dragged !== null) e.preventDefault(); }} onDrop={(e) => { if (dragged !== null) { e.preventDefault(); if (dragged !== i) put(dragged, i); setDragged(null); } }}
              className={cn(tile, wide(i), dragged === i && 'opacity-50', problems[`images.${i}`] && 'border-alert')}>
              <button onClick={() => setOpen(p.key)} aria-label={t('describe', { n: i + 1 })} className="min-h-0 flex-1 cursor-pointer bg-mist"><img src={p.url} alt={p.alt[locale] || p.alt.en || p.alt.zh || t('photo', { n: i + 1 })} draggable={false} className="aspect-square size-full object-cover" /></button>
              <span className="pointer-events-none absolute top-2 left-2 flex flex-wrap gap-1">{i === 0 && <Badge tone="solid">{t('cover')}</Badge>}{p.isAi && <Badge className="bg-white">{c('aiImage')}</Badge>}</span>
              <div className="grid grid-cols-4 border-t">
                <IconButton label={t('earlier', { n: i + 1 })} className="h-10 w-full rounded-none" disabled={i === 0} onClick={() => put(i, i - 1)}><ArrowLeft className="size-4" /></IconButton>
                <IconButton label={t('later', { n: i + 1 })} className="h-10 w-full rounded-none" disabled={i === f.photos.length - 1} onClick={() => put(i, i + 1)}><ArrowRight className="size-4" /></IconButton>
                <IconButton label={t('describe', { n: i + 1 })} className="h-10 w-full rounded-none" onClick={() => setOpen(p.key)}><PencilLine className={cn('size-4', !p.alt.en && !p.alt.zh && 'text-steel')} /></IconButton>
                <IconButton label={t('remove', { n: i + 1 })} className="h-10 w-full rounded-none" onClick={() => edit((x) => ({ photos: x.photos.filter((y) => y.key !== p.key) }), 'images')}><Trash2 className="size-4" /></IconButton>
              </div>
              {problems[`images.${i}`] && <div className="border-t px-2 py-1.5"><Trouble>{err(problems[`images.${i}`]!)}</Trouble></div>}
            </li>
          ))}
          {waiting.map((u, n) => <li key={u.key} className={cn(tile, wide(f.photos.length + n))}><img src={u.preview} alt="" className="aspect-square size-full object-cover opacity-50" /><LoaderCircle className={cn('absolute inset-0 m-auto size-7 text-navy', u.state === 'sending' && 'animate-spin')} aria-hidden /></li>)}
          {room > 0 && (
            <li className={cn('flex min-h-44 flex-col items-center justify-center gap-3 rounded-md border border-dashed border-line-strong p-4 text-center', !f.photos.length && !waiting.length && 'col-span-2 min-h-64 sm:col-span-4', problems.images && 'border-alert')}>
              <PickButton multiple onFiles={add} size={f.photos.length ? 'sm' : 'md'} className={f.photos.length ? 'h-10' : undefined} data-invalid={problems.images ? 'true' : undefined}>{t('add')}</PickButton>
              {!f.photos.length && <p className="text-sm">{t('drop')}</p>}
              {!f.photos.length && <p className="text-xs text-steel">{t('types')}</p>}
              {problems.images && <Trouble>{err(problems.images)}</Trouble>}
            </li>
          )}
        </ul>
      </DropArea>
      <div className="mt-3 flex flex-col gap-2 empty:hidden"><UploadStatus uploads={uploads} />{skipped > 0 && <p role="status" className="text-sm text-steel">{t('full', { count: skipped, max: MAX_PHOTOS })}</p>}</div>
      <p aria-live="polite" className="sr-only">{said}</p>
      <Dialog open={!!photo} onOpenChange={(o) => !o && setOpen(null)} title={t('altTitle')} description={t('altBody')} footer={<Button onClick={() => setOpen(null)}>{t('done')}</Button>}>
        {photo && (
          <div className="flex flex-col gap-5">
            <img src={photo.url} alt="" className="max-h-64 w-full rounded-md bg-mist object-contain" />
            {readerFirst(locale).map((l) => <Field key={l} label={c(`languageNames.${l}`)}><Input lang={LOCALE_META[l].bcp47} maxLength={300} value={photo.alt[l]} placeholder={l === 'zh' ? t('altExampleZh') : t('altExample')} onChange={(e) => change(photo.key, { alt: { ...photo.alt, [l]: e.target.value } })} /></Field>)}
            <Field label={t('credit')} optional={c('optional')}><Input maxLength={200} value={photo.credit} onChange={(e) => change(photo.key, { credit: e.target.value })} /></Field>
            <div><Checkbox label={t('isAi')} checked={photo.isAi} disabled={photo.aiFixed} onChange={(e) => change(photo.key, { isAi: e.target.checked })} /><p className="pl-7 text-xs text-steel">{photo.aiFixed ? t('isAiFixed') : t('isAiHint')}</p></div>
          </div>
        )}
      </Dialog>
    </Section>
  );
}
