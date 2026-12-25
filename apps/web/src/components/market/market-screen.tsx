'use client';
import { startTransition, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { PRODUCT_SORTS, type CategoryNode, type ProductSearchResult } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/field';
import { Pager } from '@/components/ui/pager';
import { useMe, usePreferences, type ShopMode } from '@/components/shell/preferences';
import { FilterChips, useFilterWords } from './chips';
import { ComparableGrid, CompareTray } from './compare-tray';
import { FilterSheet } from './filter-sheet';
import { MarketFilters } from './filters';
import { FilterNav, Results, useFilterNav } from './nav';
import { change, hrefOf, type Params } from './query';
import { UnderstandRequest } from './understand';

/** Nearby searches that do have results, found by the server when this one has none. */
export interface WayOut { id: string; params: Params; total: number }
interface Props { params: Params; mode: ShopMode; result: ProductSearchResult; categories: CategoryNode[]; waysOut: WayOut[]; names: { category?: string; supplier?: string } }

/** `params` are those of the empty result itself, not the ones being loaded next. */
function NothingFound({ params, waysOut, names, mode, canRequest }: Pick<Props, 'params' | 'waysOut' | 'names' | 'mode'> & { canRequest: boolean }) {
  const t = useTranslations('market.empty');
  const modes = useTranslations('common.modes');
  const words = useFilterWords(names);
  const request = params.asked ?? params.q;
  return (
    <div className="grid gap-10 border-t pt-8 md:grid-cols-2">
      <section>
        <h2 className="text-lg">{waysOut.length ? t('widen') : t('nothingNear')}</h2>
        {waysOut.length > 0 ? (
          <ul className="mt-3 divide-y border-y">
            {waysOut.map((w) => (
              <li key={w.id}><Link href={hrefOf('/market', w.params)} className="flex min-h-12 items-center justify-between gap-4 py-2 hover:text-navy hover:underline">
                <span className="min-w-0 break-words">{w.id.startsWith('mode:') ? t('inMode', { mode: modes(w.params.mode as ShopMode) }) : t('without', { filter: words(w.id, params) })}</span>
                <span className="data shrink-0 text-sm text-steel">{t('count', { count: w.total })}</span>
              </Link></li>
            ))}
          </ul>
        ) : <p className="mt-2 text-steel">{t('nothingNearBody')} <Link href={`/market?mode=${mode}`} className="font-medium text-navy underline underline-offset-2">{t('seeAll')}</Link></p>}
      </section>
      {canRequest && (
        <section>
          <h2 className="text-lg">{t('askTitle')}</h2>
          <p className="mt-2 mb-4 max-w-prose text-steel">{t('askBody')}</p>
          <Button asChild><Link href={request ? `/rfqs/new?q=${encodeURIComponent(request)}` : '/rfqs/new'}>{t('ask')}</Link></Button>
        </section>
      )}
    </div>
  );
}

function Screen({ params, mode, result, categories, waysOut, names }: Props) {
  const t = useTranslations('market');
  const me = useMe();
  const { mode: preferred, setMode } = usePreferences();
  const { go } = useFilterNav();
  const canRequest = me?.org?.type !== 'SUPPLIER';
  // The address wins. Bring the switch in the header into line with it, also after Back. As a
  // transition, so the header finishes hydrating with the value it was rendered with.
  useEffect(() => { if (params.mode && params.mode !== preferred) startTransition(() => setMode(params.mode as ShopMode)); }, [params.mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const title = params.q ? t('titleSearch', { q: params.q }) : names.category ?? (names.supplier ? t('titleSupplier', { name: names.supplier }) : params.asked ? t('titleRequest') : t('titleAll'));
  const filters = <MarketFilters categories={categories} facets={result.facets} />;
  return (
    <>
      <div className="shell grid gap-x-10 pt-8 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside aria-label={t('filters.title')} className="hidden lg:block">{filters}</aside>
        <div className="min-w-0">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <h1 id="results-title" tabIndex={-1} className="text-2xl break-words outline-none">{title}</h1>
              <p role="status" className="mt-1 text-sm text-steel">{t(`count.${mode}`, { count: result.total })}</p>
            </div>
            <div className="flex w-full gap-2 sm:w-auto">
              <FilterSheet show={t('filters.show', { count: result.total })} className="flex-1 lg:hidden">{filters}</FilterSheet>
              <div className="min-w-0 flex-1 sm:w-52">
                <Select aria-label={t('sort.label')} value={params.sort ?? 'relevance'} onChange={(e) => go({ sort: e.target.value })}>
                  {PRODUCT_SORTS.map((s) => <option key={s} value={s}>{t(`sort.${s}`)}</option>)}
                </Select>
              </div>
            </div>
          </div>
          <UnderstandRequest key={params.q ?? ''} mode={mode} category={names.category} canRequest={canRequest} />
          {!params.asked && <div className="mb-6 empty:hidden"><FilterChips category={names.category} supplier={names.supplier} /></div>}
          <Results>
            {result.items.length > 0 && <h2 className="sr-only">{t('list')}</h2>}
            {result.items.length ? <ComparableGrid products={result.items} mode={mode} /> : <NothingFound params={params} waysOut={waysOut} names={names} mode={mode} canRequest={canRequest} />}
            <Pager page={result.page} pageSize={result.pageSize} total={result.total} href={(page) => hrefOf('/market', change(params, { page }))} />
          </Results>
        </div>
      </div>
      <CompareTray products={result.items} />
    </>
  );
}

export const MarketScreen = (props: Props) => <FilterNav path="/market" params={props.params}><Screen {...props} /></FilterNav>;
