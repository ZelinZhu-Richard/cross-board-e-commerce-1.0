'use client';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Star } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { LOCALE_META, type Locale, type Page, type ReviewView } from '@zelo/shared';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback';
import { Badge } from '@/components/ui/misc';
import { Time } from '@/components/ui/time';
import { ReportButton } from './report-button';

function Review({ review: r }: { review: ReviewView }) {
  const t = useTranslations('product.reviews');
  const common = useTranslations('common');
  const locale = useLocale() as Locale;
  const translated = r.locale === locale ? undefined : r.translations[locale];
  return (
    <li className="grid gap-x-8 gap-y-3 py-6 md:grid-cols-[11rem_minmax(0,1fr)]">
      <div>
        <p className="flex gap-0.5" role="img" aria-label={t('stars', { count: r.rating })}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} aria-hidden className={cn('size-4', n <= r.rating ? 'fill-ink text-ink' : 'text-line-strong')} />)}</p>
        <p className="mt-2 text-sm font-medium">{r.author}</p>
        <Time value={r.createdAt} className="text-xs text-steel" />
      </div>
      <div className="max-w-prose">
        <p lang={LOCALE_META[translated ? locale : r.locale].bcp47} className="whitespace-pre-line">{translated ?? r.body}</p>
        {translated && (
          <div className="mt-3 text-sm text-steel">
            <Badge>{common('aiText')}</Badge>
            <p className="mt-2"><span className="font-medium">{t('original')}</span> <span lang={LOCALE_META[r.locale].bcp47} className="whitespace-pre-line">{r.body}</span></p>
          </div>
        )}
        <ReportButton type="REVIEW" id={r.id} className="mt-1" />
      </div>
    </li>
  );
}

/** `first` is null when the server could not read them; the browser then tries itself. */
export function Reviews({ slug, first }: { slug: string; first: Page<ReviewView> | null }) {
  const t = useTranslations('product.reviews');
  const q = useInfiniteQuery({
    queryKey: ['reviews', slug], initialPageParam: 1, initialData: first ? { pages: [first], pageParams: [1] } : undefined,
    queryFn: ({ pageParam, signal }) => api.get<Page<ReviewView>>(`/products/${slug}/reviews?page=${pageParam}`, signal),
    getNextPageParam: (last) => (last.page * last.pageSize < last.total ? last.page + 1 : undefined),
  });
  if (!q.data) return q.isError ? <ErrorState error={q.error} onRetry={() => void q.refetch()} /> : <Skeleton className="h-40" />;
  // A review written while someone reads moves the later ones down a place, so the same one can arrive twice.
  const list = [...new Map(q.data.pages.flatMap((p) => p.items).map((r) => [r.id, r])).values()];
  if (!list.length) return <EmptyState title={t('emptyTitle')} body={t('emptyBody')} className="py-8" />;
  return (
    <>
      <ul className="divide-y border-y">{list.map((r) => <Review key={r.id} review={r} />)}</ul>
      {q.isFetchNextPageError && <div className="mt-6"><ErrorState error={q.error} onRetry={() => void q.fetchNextPage()} /></div>}
      {q.hasNextPage && !q.isFetchNextPageError && <Button variant="secondary" className="mt-6" busy={q.isFetchingNextPage} onClick={() => void q.fetchNextPage()}>{t('more')}</Button>}
    </>
  );
}
