import { CircleAlert, CircleCheck } from 'lucide-react';
import { getLocale, getTranslations } from 'next-intl/server';
import type { Locale } from '@zelo/shared';
import { FigureLink, FigureText } from '@/components/chat/figure-text';
import { numberExamples, type NumberExample } from './number-example';

async function Example({ data, first }: { data: NumberExample; first?: boolean }) {
  const t = await getTranslations('info.protection.numbers');
  return (
    <figure className={first ? 'pb-5' : 'border-t pt-5'}>
      <figcaption className={`flex items-start gap-2 text-sm font-medium ${data.ok ? 'text-ok' : 'text-alert'}`}>
        {data.ok ? <CircleCheck className="mt-0.5 size-4 shrink-0" aria-hidden /> : <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />}{t(data.ok ? 'good' : 'bad')}
      </figcaption>
      <FigureLink>
        <dl className="mt-3 grid gap-x-8 gap-y-3 md:grid-cols-2">
          {(['original', 'translation'] as const).map((k) => (
            <div key={k}>
              <dt className="text-xs text-steel">{t(k)}</dt>
              <dd lang={data[k].locale === 'zh' ? 'zh-Hans' : 'en'} className="mt-0.5 leading-relaxed"><FigureText text={data[k].text} figures={data[k].figures} bad={new Set(data[k].bad)} /></dd>
            </div>
          ))}
        </dl>
      </FigureLink>
      {data.says && <p className="mt-3 text-sm text-steel">{t('wrong', data.says)}</p>}
    </figure>
  );
}
export async function NumberCheck() {
  const { right, wrong } = numberExamples((await getLocale()) as Locale);
  return <div className="rounded-md bg-mist p-4 sm:p-6"><Example data={right} first /><Example data={wrong} /></div>;
}
