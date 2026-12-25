import { useTranslations } from 'next-intl';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/ui/misc';
import { imageAt } from '@/components/product/images';

/** Photographs of the place, one large and the rest beside it. */
export function Workshop({ urls, ai, isDemo }: { urls: string[]; /** The ones made by AI. */ ai: string[]; isDemo: boolean }) {
  const t = useTranslations('product.store');
  const c = useTranslations('common');
  if (!urls.length) return null;
  return (
    <section aria-labelledby="workshop-title">
      <h2 id="workshop-title" className="mb-4 text-xl">{t('workshop')}</h2>
      <ul className={cn('grid gap-2 md:gap-3', urls.length > 1 && 'grid-cols-2 md:grid-cols-3')}>
        {urls.map((u, n) => {
          const lead = n === 0 && urls.length > 1;
          return <li key={`${n}-${u}`} className={cn('relative overflow-hidden rounded-md bg-mist', lead && 'col-span-2 row-span-2', urls.length === 2 && n === 1 && 'max-md:col-span-2', urls.length === 1 && 'max-w-3xl')}><img src={imageAt(u, lead ? 1200 : 700, lead ? 900 : 525)} alt={t('photo', { n: n + 1 })} width={1200} height={900} loading="lazy" className="aspect-4/3 size-full object-cover" />{ai.includes(u) && <Badge className="absolute bottom-2 left-2 bg-white">{c('aiImage')}</Badge>}</li>;
        })}
      </ul>
      {isDemo && <p className="mt-2 text-xs text-steel">{t('stockPhotos')}</p>}
    </section>
  );
}
