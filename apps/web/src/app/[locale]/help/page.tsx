import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ACCEPTED_CHAT_FILES } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { BRAND } from '@/lib/brand';
import { HELP, type HelpSection } from '@/components/info/help-items';
import { HelpList, type HelpGroup } from '@/components/info/help-list';
import { Prose, textLink } from '@/components/info/prose';
import { plainText } from '@/components/info/prose-parse';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ find?: string | string[] }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations({ locale: (await params).locale, namespace: 'info.help' });
  return { title: t('title'), description: t('description', { brand: BRAND }) };
}

export default async function HelpPage({ params, searchParams }: Props) {
  setRequestLocale((await params).locale);
  const [t, asked] = await Promise.all([getTranslations('info.help'), searchParams]);
  const q = (Array.isArray(asked.find) ? asked.find[0] : asked.find)?.slice(0, 80) ?? '';
  // Read from the list the server checks against, so this page never promises a type that is refused.
  const types = ACCEPTED_CHAT_FILES.map((k) => `- ${t('fileKind', { kind: t(`fileKinds.${k.kind}`), endings: k.extensions.map((x) => x.slice(1).toUpperCase()).join(', ') })}`).join('\n');
  const sections = Object.keys(HELP) as HelpSection[];
  const groups: HelpGroup[] = sections.map((s) => ({
    id: s,
    title: t(`sections.${s}`),
    items: Object.entries(HELP[s] as Record<string, Record<string, string>>).map(([id, links]) => {
      const answer = t(`items.${id}.a` as 'items.account.a', { types });
      const more = Object.entries(links);
      return {
        id, question: t(`items.${id}.q` as 'items.account.q'), text: plainText(answer),
        answer: (
          <>
            <Prose text={answer} />
            {more.length > 0 && <p className="mt-3 flex flex-wrap items-center gap-x-4 text-sm"><span className="text-steel">{t('more')}</span>{more.map(([k, href]) => <Link key={k} href={href} className={`${textLink} inline-flex min-h-10 items-center`}>{t(`links.${k}` as 'links.market')}</Link>)}</p>}
          </>
        ),
      };
    }),
  }));
  const all = groups.reduce((n, g) => n + g.items.length, 0);
  return (
    <div className="shell py-10 md:py-14">
      <h1 className="text-2xl md:text-3xl">{t('title')}</h1>
      <p className="mt-4 mb-6 text-lg text-steel">{t('lead')}</p>
      <HelpList
        groups={groups} initial={q}
        words={{ search: t('search'), placeholder: t('placeholder'), go: t('go'), clear: t('clear'), noneBody: t('noneBody'), none: t('none', { q: '\u0000' }), count: Object.fromEntries(Array.from({ length: all }, (_, n) => [n + 1, t('count', { count: n + 1 })])) }}
      />
    </div>
  );
}
