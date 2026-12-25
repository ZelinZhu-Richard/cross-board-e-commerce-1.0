import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { formatMoney, splitByPercent, STAGE_ACTOR, STAGE_FLOW, type Locale } from '@zelo/shared';
import { BRAND } from '@/lib/brand';
import { NumberCheck } from '@/components/info/number-check';
import { InlineProse, Prose } from '@/components/info/prose';
import { Toc } from '@/components/info/toc';
import { Badge } from '@/components/ui/misc';
import { Money } from '@/components/ui/money';

type Props = { params: Promise<{ locale: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: 'info.protection' });
  return { title: t('title'), description: t('description', { brand: BRAND }) };
}

const SECTIONS = ['quotes', 'numbers', 'timeline', 'payments', 'cancel', 'missing'] as const;
const EXAMPLE = { total: 552_000, percents: [30, 70], steps: ['deposit', 'balance'], unlocks: ['unlocksWork', 'unlocksShipping'] } as const;

export default async function ProtectionPage({ params }: Props) {
  const locale = (await params).locale as Locale;
  setRequestLocale(locale);
  const [t, i] = await Promise.all([getTranslations('info.protection'), getTranslations('info')]);
  const actor = (s: (typeof STAGE_FLOW.WHOLESALE)[number]) => (s === 'PAID' ? 'BUYER' : (STAGE_ACTOR[s] ?? 'AUTO'));
  const amounts = splitByPercent(EXAMPLE.total, [...EXAMPLE.percents]);
  const after = 'mt-5 max-w-[68ch]';
  const Section = ({ id, children }: { id: (typeof SECTIONS)[number]; children?: ReactNode }) => (
    <section aria-labelledby={id} className="border-t py-10 first:border-t-0 first:pt-0">
      <h2 id={id} className="text-xl">{t(`${id}.title`)}</h2>
      <Prose text={t(`${id}.text`, { brand: BRAND })} className="mt-4" />
      {children}
    </section>
  );
  return (
    <div className="shell py-10 md:py-14">
      <h1 className="text-2xl md:text-3xl">{t('title')}</h1>
      <p className="mt-4 max-w-[60ch] text-lg text-steel">{t('lead', { brand: BRAND })}</p>
      <p className="mt-6 flex max-w-[76ch] gap-3 rounded-md bg-alert-tint px-4 py-3 text-sm"><TriangleAlert className="mt-0.5 size-4 shrink-0 text-alert" aria-hidden />{t('warning')}</p>
      <div className="mt-10 grid gap-x-16 gap-y-8 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <Toc label={i('onThisPage')} items={SECTIONS.map((id) => ({ id, text: t(`${id}.title`) }))} />
        <div className="max-w-3xl">
          <Section id="quotes" />
          <Section id="numbers"><div className="mt-6"><NumberCheck /></div><Prose text={t('numbers.after')} className={after} /></Section>
          <Section id="timeline">
            <table className="mt-6 w-full max-w-lg text-sm">
              <caption className="pb-2 text-left font-medium">{t('timeline.caption')}</caption>
              <thead><tr className="border-b text-steel"><th scope="col" className="py-2 text-left font-medium">{t('timeline.step')}</th><th scope="col" className="py-2 text-left font-medium">{t('timeline.by')}</th></tr></thead>
              <tbody>
                {STAGE_FLOW.WHOLESALE.map((s) => {
                  const who = actor(s);
                  return <tr key={s} className="border-b"><th scope="row" className="py-2.5 pr-4 text-left font-medium">{t(`timeline.stages.${s}`)}</th><td className="w-2/5 py-2.5">{who === 'BUYER' ? <Badge>{t(`timeline.who.${who}`)}</Badge> : <span className="text-steel">{t(`timeline.who.${who}`)}</span>}</td></tr>;
                })}
              </tbody>
            </table>
            <p className={after}>{t('timeline.after')}</p>
          </Section>
          <Section id="payments">
            <table className="mt-6 w-full max-w-2xl text-sm">
              <caption className="pb-2 text-left font-medium">{t('payments.caption', { total: formatMoney(EXAMPLE.total, 'USD', locale) })}</caption>
              <thead><tr className="border-b text-steel"><th scope="col" className="py-2 pr-4 text-left font-medium">{t('payments.stepName')}</th><th scope="col" className="py-2 pr-4 text-right font-medium sm:pr-10">{t('payments.amount')}</th><th scope="col" className="py-2 text-left font-medium">{t('payments.when')}</th></tr></thead>
              <tbody>
                {EXAMPLE.steps.map((s, n) => <tr key={s} className="border-b align-top"><th scope="row" className="py-2.5 pr-4 text-left font-medium">{t(`payments.${s}`, { percent: EXAMPLE.percents[n]! })}</th><td className="py-2.5 pr-4 text-right sm:pr-10"><Money amount={amounts[n]!} currency="USD" /></td><td className="py-2.5 text-steel">{t(`payments.${EXAMPLE.unlocks[n]!}`)}</td></tr>)}
              </tbody>
            </table>
            <p className={after}>{t('payments.after')}</p>
          </Section>
          <Section id="cancel" />
          <Section id="missing"><p className={after}><InlineProse text={t('missing.report')} /></p></Section>
        </div>
      </div>
    </div>
  );
}
