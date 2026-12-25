'use client';
import { useState } from 'react';
import { Check, LoaderCircle } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import type { DesignRow, OrgType } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/ui/misc';
import { Time } from '@/components/ui/time';
import { DESIGN_FILTERS, face, matches, type DesignFilter } from './designs';
import { useLive } from './use-live';

function Tile({ design: d, side, eager }: { design: DesignRow; side: OrgType; eager: boolean }) {
  const t = useTranslations('requests.designs');
  const c = useTranslations('common');
  const { version: v, newer } = face(d);
  const mine = v.approvedBy.includes(side);
  const both = v.approvedBy.length === 2;
  const one = v.approvedBy.length === 1;
  return (
    <article className="group relative mb-8 break-inside-avoid">
      <div className="relative overflow-hidden rounded-md border bg-mist">
        {v.file ? <img src={v.file.url} alt={t('alt', { title: d.title, n: v.version })} width={v.file.width ?? 1024} height={v.file.height ?? 1024} loading={eager ? 'eager' : 'lazy'} className="h-auto max-h-[36rem] w-full object-cover" />
          : <div className={cn('grid aspect-square place-items-center p-6 text-center text-sm', v.status === 'FAILED' ? 'text-alert' : 'text-steel')}>{v.status === 'FAILED' ? t('failed') : <span className="flex flex-col items-center gap-2"><LoaderCircle className="size-6 animate-spin" aria-hidden />{t('drawing')}</span>}</div>}
        {v.file && <Badge className="absolute bottom-2 left-2 border bg-white">{v.source === 'AI' || v.file.isAi ? c('aiImage') : t('uploaded')}</Badge>}
      </div>
      <h2 className="mt-3 text-base leading-snug"><Link href={`/messages/${d.conversationId}?tab=designs`} className="break-words after:absolute after:inset-0 group-hover:underline">{d.title}</Link></h2>
      <p className="data text-xs text-steel"><span className="mr-3">{t('with', { name: d.otherName })}</span><span className="mr-3">{t('version', { n: v.version })}</span><Time value={v.createdAt} /></p>
      {v.status === 'READY' && <p className={cn('mt-1 flex items-start gap-1.5 text-sm', both ? 'font-medium text-ok' : !mine && one ? 'font-medium text-navy' : 'text-steel')}>{both && <Check className="mt-0.5 size-4 shrink-0" aria-hidden />}{both ? t('both') : mine ? t('onlyYou', { name: d.otherName }) : one ? t('onlyThem', { name: d.otherName }) : t('nobody')}</p>}
      {newer && <p className="text-xs text-steel">{t('newer', { n: newer.version })}</p>}
    </article>
  );
}

export function DesignWall({ initial, side }: { initial: DesignRow[]; side: OrgType }) {
  const t = useTranslations('requests.designs');
  const [filter, setFilter] = useState<DesignFilter>('all');
  useLive('designs');
  const { data } = useQuery({
    queryKey: ['designs'], queryFn: ({ signal }) => api.get<DesignRow[]>('/designs', signal), initialData: initial, staleTime: 0,
    // A picture takes about a minute. The socket says when it is ready; this covers a lost connection.
    refetchInterval: (q) => (q.state.data?.some((d) => d.versions.some((v) => v.status === 'GENERATING')) ? 10_000 : false),
  });
  const shown = data.filter((d) => matches(d, side, filter));
  return (
    <>
      <div role="group" aria-label={t('filter')} className="-ml-3 mb-6 flex flex-wrap gap-1">
        {DESIGN_FILTERS.map((f) => <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className="data h-10 rounded-sm px-3 text-sm font-medium text-steel transition-colors hover:text-ink aria-pressed:bg-navy-tint aria-pressed:text-navy">{t(`filters.${f}`, { count: data.filter((d) => matches(d, side, f)).length })}</button>)}
      </div>
      {shown.length ? <ul className="columns-1 gap-6 min-[28rem]:columns-2 md:columns-3 xl:columns-4">{shown.map((d, i) => <li key={d.id}><Tile design={d} side={side} eager={i < 4} /></li>)}</ul> : <p className="rounded-lg bg-mist px-6 py-8 text-steel">{t('noMatch')}</p>}
    </>
  );
}
