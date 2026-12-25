import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { pickText, type HomeFeed, type Locale, type ProductCard } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { BRAND } from '@/lib/brand';
import { serverGet } from '@/lib/server-api';
import { isDemoId } from '@/components/admin/demo';
import { InlineProse, Prose } from '@/components/info/prose';
import { Badge, T } from '@/components/ui/misc';

type Props = { params: Promise<{ locale: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: 'info.about' });
  return { title: { absolute: t('title', { brand: BRAND }) }, description: t('description', { brand: BRAND }) };
}

/** One example product from each category, so the four trades are all in the picture. */
function oneOfEach(feed: HomeFeed | null): ProductCard[] {
  const seen = new Map<string, ProductCard>();
  const root = new Map((feed?.categories ?? []).flatMap((c) => [[c.slug, c.slug] as const, ...c.children.map((x) => [x.slug, c.slug] as const)]));
  for (const p of feed ? [...feed.customizable, ...feed.bulk, ...feed.readyToShip, ...feed.newest] : []) {
    const key = root.get(p.categorySlug) ?? p.categorySlug;
    if (p.image && isDemoId(p.id) && !seen.has(key)) seen.set(key, p);
  }
  return [...seen.values()].slice(0, 4);
}

const ROWS = [['chat', 'works'], ['deals', 'works'], ['payments', 'simulated'], ['goods', 'simulated'], ['companies', 'simulated'], ['email', 'missing']] as const;

export default async function AboutPage({ params }: Props) {
  const locale = (await params).locale as Locale;
  setRequestLocale(locale);
  const [t, c, feed] = await Promise.all([getTranslations('info.about'), getTranslations('common'), serverGet<HomeFeed>('/home').catch(() => null)]);
  const photos = oneOfEach(feed);
  return (
    <div className="shell py-10 md:py-14">
      <h1 className="text-2xl md:text-3xl">{t('title', { brand: BRAND })}</h1>
      <p className="mt-4 max-w-[60ch] text-lg text-steel">{t('lead')}</p>

      {photos.length === 4 && (
        <section aria-label={t('photos', { brand: BRAND })} className="mt-10">
          <ul className="grid grid-cols-2 gap-x-3 gap-y-5 md:grid-cols-[1.4fr_1fr_1fr_1.4fr]">
            {photos.map((p) => (
              <li key={p.id} className="relative min-w-0">
                <Link href={`/product/${p.slug}`} className="group block">
                  <img src={p.image!.url} alt={pickText(p.image!.alt, locale) || pickText(p.title, locale)} width={1200} height={1200} className="aspect-square w-full rounded-md bg-mist object-cover md:aspect-auto md:h-80" />
                  <span className="mt-2 block text-sm group-hover:underline"><T text={p.title} /></span>
                </Link>
                {p.image!.isAi && <Badge className="absolute top-2 left-2 bg-white">{c('aiImage')}</Badge>}
              </li>
            ))}
          </ul>
          <p className="mt-5 flex flex-wrap items-center gap-2 text-sm text-steel"><Badge>{c('demo')}</Badge>{t('photosNote')}</p>
        </section>
      )}

      <div className="mt-14 grid gap-x-16 gap-y-10 lg:grid-cols-[3fr_2fr]">
        <section><h2 className="text-xl">{t('chatTitle')}</h2><Prose text={t('chat', { brand: BRAND })} className="mt-4" /></section>
        <section><h2 className="text-xl">{t('aiTitle')}</h2><Prose text={t('ai')} className="mt-4" /></section>
      </div>

      <section className="mt-14">
        <h2 id="state" className="text-xl">{t('stateTitle')}</h2>
        <table aria-labelledby="state" className="mt-4 w-full border-t">
          <thead className="sr-only"><tr><th scope="col">{t('part')}</th><th scope="col">{t('state')}</th></tr></thead>
          <tbody>
            {ROWS.map(([key, state]) => (
              <tr key={key} className="grid gap-x-8 gap-y-1 border-b py-4 md:grid-cols-[minmax(14rem,1fr)_2fr]">
                <th scope="row" className="text-left font-medium">{t(`rows.${key}.name`)}</th>
                <td className="text-steel"><Badge tone={state === 'works' ? 'ok' : 'neutral'} className="mr-2.5 align-[1px]">{t(state)}</Badge>{t(`rows.${key}.text`)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="mt-14">
        <h2 className="text-xl">{t('whoTitle', { brand: BRAND })}</h2>
        <p className="mt-4 max-w-[68ch]"><InlineProse text={t('who', { brand: BRAND })} /></p>
      </section>
    </div>
  );
}
