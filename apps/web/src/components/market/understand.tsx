'use client';
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import type { InterpretResult, Locale } from '@zelo/shared';
import { Link, useRouter } from '@/i18n/routing';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { useErrorText } from '@/components/ui/feedback';
import type { ShopMode } from '@/components/shell/preferences';
import { FilterChips } from './chips';
import { useFilterNav } from './nav';
import { hrefOf, looksLikeRequest, readProductParams, readSupplierParams, type Params } from './query';

const asText = (query: object): Params => Object.fromEntries(Object.entries(query).map(([k, v]) => [k, String(v)]));

/** Reads a sentence into filters. The person sees every filter it set and can take each one off. */
export function UnderstandRequest({ path = '/market', mode, category, canRequest }: { /** The search this stands on. A sentence about the other one leads there. */ path?: '/market' | '/suppliers'; mode?: ShopMode; category?: string; canRequest: boolean }) {
  const t = useTranslations('market.understand');
  const locale = useLocale() as Locale;
  const errorText = useErrorText();
  const { params, open } = useFilterNav();
  const router = useRouter();
  const [asTyped, setAsTyped] = useState<string | null>(null);
  const read = useMutation({
    mutationFn: (text: string) => api.post<InterpretResult>('/search/interpret', { text, locale }),
  });
  // Given to `mutate`, so nothing happens when the person has left this page before the answer came.
  const ask = (text: string) => read.mutate(text, {
    onSuccess: (r) => {
      if (!r.usedAi) { setAsTyped(text); return; }
      const found = readProductParams(asText(r.query));
      const [to, next] = r.suppliers
        ? ['/suppliers' as const, readSupplierParams({ ...asText(r.suppliers.query), missed: r.suppliers.unmatched, asked: text })]
        : ['/market' as const, { ...found, ...(found.mode ?? mode ? { mode: (found.mode ?? mode)! } : {}), asked: text }];
      if (to === path) open(next); else router.push(hrefOf(to, next));
    },
  });

  if (params.asked) {
    return (
      <section aria-labelledby="understood" className="mb-6 rounded-md bg-mist px-4 py-4 md:px-5">
        <h2 id="understood" className="text-base [font-stretch:100%]">{t('readTitle')}</h2>
        <blockquote className="mt-1 mb-3 max-w-prose text-sm break-words text-steel">{t('quoted', { text: params.asked })}</blockquote>
        <FilterChips category={category} label={t('found')} />
        {params.missed && <p className="mt-3 max-w-prose text-sm">{t('missed', { words: params.missed })}</p>}
        <p className="mt-3 text-xs text-steel">{t('check')} <Link href={hrefOf(path, { q: params.asked.slice(0, 200), ...(mode && { mode }) })} className="font-medium text-navy underline underline-offset-2">{t('useMyWords')}</Link></p>
      </section>
    );
  }
  const q = params.q;
  if (!looksLikeRequest(q)) return null;
  const off = asTyped === q;
  return (
    <section aria-label={t('action')} className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-md bg-mist px-4 py-4 md:px-5">
      <div role="status" className="max-w-prose min-w-0 flex-1 basis-64 text-sm">
        {off ? <p>{t('unavailable')}</p> : read.isError ? <p className="text-alert">{errorText(read.error)}</p> : <p>{t('offer')}</p>}
      </div>
      {off ? canRequest && <Button asChild variant="secondary"><Link href={`/rfqs/new?q=${encodeURIComponent(q!)}`}>{t('askSuppliers')}</Link></Button> : <Button variant="secondary" busy={read.isPending} onClick={() => ask(q!)}>{t('action')}</Button>}
    </section>
  );
}
