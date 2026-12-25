import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Link } from '@/i18n/routing';
import { BRAND } from '@/lib/brand';
import { CookieTable } from '@/components/info/cookie-table';
import { isLegalDoc, LEGAL_DOCS, LEGAL_SECTIONS, LEGAL_UPDATED } from '@/components/info/legal-docs';
import { InlineProse, Prose, textLink } from '@/components/info/prose';
import { Toc } from '@/components/info/toc';
import { formatDay } from '@/components/info/format-date';

type Props = { params: Promise<{ locale: string; doc: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, doc } = await params;
  if (!isLegalDoc(doc)) return {};
  const t = await getTranslations({ locale, namespace: 'info.legal' });
  return { title: t(`${doc}.title`), description: t(`${doc}.description`, { brand: BRAND }) };
}

export default async function LegalPage({ params }: Props) {
  const { locale, doc } = await params;
  setRequestLocale(locale);
  if (!isLegalDoc(doc)) notFound();
  const [t, i] = await Promise.all([getTranslations('info.legal'), getTranslations('info')]);
  const word = (key: string, part: 'h' | 't') => t(`${doc}.s.${key}.${part}` as 'terms.s.who.h', { brand: BRAND });
  const sections = LEGAL_SECTIONS[doc];
  return (
    <div className="shell py-10 md:py-14">
      <h1 className="text-2xl md:text-3xl">{t(`${doc}.title`)}</h1>
      <p className="mt-4 max-w-[60ch] text-lg text-steel">{t(`${doc}.lead`, { brand: BRAND })}</p>
      <p className="mt-3 text-sm text-steel"><time dateTime={LEGAL_UPDATED}>{t('updated', { date: formatDay(LEGAL_UPDATED, locale) })}</time></p>
      <aside aria-labelledby="draft" className="mt-6 max-w-[76ch] border-l-4 border-navy bg-mist px-4 py-3 text-sm">
        <p id="draft" className="font-medium">{t('draftTitle')}</p>
        <p className="mt-1"><InlineProse text={t('draft')} /></p>
      </aside>
      <div className="mt-10 grid gap-x-16 gap-y-8 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <Toc label={i('onThisPage')} items={sections.map((id) => ({ id, text: word(id, 'h') }))} />
        <div className="flex flex-col gap-10">
          {sections.map((id) => (
            <section key={id} aria-labelledby={id}>
              <h2 id={id} className="text-lg">{word(id, 'h')}</h2>
              <Prose text={word(id, 't')} className="mt-3" />
              {doc === 'privacy' && id === 'cookies' && <CookieTable />}
            </section>
          ))}
          <nav aria-label={t('other')} className="flex flex-wrap items-center gap-x-6 border-t pt-4 text-sm">
            <span className="text-steel">{t('other')}</span>
            {LEGAL_DOCS.filter((d) => d !== doc).map((d) => <Link key={d} href={`/legal/${d}`} className={`${textLink} inline-flex min-h-10 items-center`}>{t(`docs.${d}`)}</Link>)}
          </nav>
        </div>
      </div>
    </div>
  );
}
