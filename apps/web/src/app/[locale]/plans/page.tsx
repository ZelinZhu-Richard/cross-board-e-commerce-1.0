import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/routing';
import { BRAND } from '@/lib/brand';
import { getMe } from '@/lib/server-api';
import { LIMITS } from '@/components/info/limits';
import { Button } from '@/components/ui/button';

type Props = { params: Promise<{ locale: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: 'info.plans' });
  return { title: t('title'), description: t('description', { brand: BRAND }) };
}

const GROUPS = { both: ['chat', 'assistant', 'designs', 'files', 'team'], buyers: ['browse', 'rfq', 'orders'], suppliers: ['storefront', 'products', 'listing', 'badge'] } as const;
const IDEAS = ['ai', 'team', 'ads'] as const;

export default async function PlansPage({ params }: Props) {
  setRequestLocale((await params).locale);
  const [t, me] = await Promise.all([getTranslations('info.plans'), getMe()]);
  return (
    <div className="shell py-10 md:py-14">
      <h1 className="text-2xl md:text-3xl">{t('title')}</h1>
      <p className="mt-4 max-w-[60ch] text-lg text-steel">{t('lead', { brand: BRAND })}</p>
      <div className="mt-6 flex flex-wrap gap-3">
        {!me && <Button asChild><Link href="/register">{t('start')}</Link></Button>}
        <Button asChild variant={me ? 'secondary' : 'quiet'}><Link href="/help">{t('ask')}</Link></Button>
      </div>

      <div className="mt-12 grid gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
        <section>
          <h2 id="free" className="text-xl">{t('freeTitle')}</h2>
          <table aria-labelledby="free" className="mt-4 w-full max-sm:block">
            <thead className="sr-only"><tr><th scope="col">{t('feature')}</th><th scope="col">{t('limit')}</th></tr></thead>
            {(Object.keys(GROUPS) as (keyof typeof GROUPS)[]).map((g) => (
              <tbody key={g} className="max-sm:block">
                <tr className="max-sm:block"><th colSpan={2} scope="rowgroup" className="border-b border-line-strong pt-6 pb-2 text-left text-sm font-medium text-steel max-sm:block">{t(`groups.${g}`)}</th></tr>
                {GROUPS[g].map((k) => (
                  <tr key={k} className="border-b max-sm:block max-sm:py-3">
                    <th scope="row" className="py-3 pr-6 text-left align-top font-medium max-sm:block max-sm:p-0 sm:w-1/2">{t(`rows.${k}.name`)}</th>
                    <td className="py-3 align-top text-steel max-sm:block max-sm:p-0 max-sm:pt-0.5">{t(`rows.${k}.limit`, LIMITS)}</td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
          <p className="mt-5 max-w-[68ch] text-sm text-steel">{t('budget')}</p>
        </section>
        <section className="self-start lg:border-l lg:pl-10">
          <h2 className="text-xl">{t('laterTitle')}</h2>
          <p className="mt-4 text-steel">{t('later')}</p>
          <dl className="mt-6 flex flex-col gap-5">
            {IDEAS.map((k) => <div key={k}><dt className="font-medium">{t(`ideas.${k}.name`)}</dt><dd className="mt-0.5 text-steel">{t(`ideas.${k}.text`)}</dd></div>)}
          </dl>
        </section>
      </div>
    </div>
  );
}
