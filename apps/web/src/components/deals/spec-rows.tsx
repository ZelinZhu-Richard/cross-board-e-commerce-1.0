'use client';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { detectLocale, SPEC_FIELDS, SPEC_TEXT_FIELDS, type Locale, type SpecFields } from '@zelo/shared';
import { cn } from '@/lib/cn';
import { Money } from '@/components/ui/money';
import { formatTime } from '@/components/ui/time';

type Field = keyof SpecFields;
const isText = (f: Field): f is (typeof SPEC_TEXT_FIELDS)[number] => (SPEC_TEXT_FIELDS as readonly string[]).includes(f);

/** The agreed details as label and value. The translation leads and the original stays right below it. */
export function SpecRows({ fields, translations, only, changed, className }: { fields: SpecFields; translations?: Partial<Record<string, string>>; only?: readonly Field[]; changed?: readonly Field[]; className?: string }) {
  const t = useTranslations('deals.spec');
  const chat = useTranslations('chat.translation');
  const locale = useLocale() as Locale;
  const format = useFormatter();
  const show = SPEC_FIELDS.filter((f) => (!only || only.includes(f)) && (fields[f] !== undefined || changed?.includes(f)));
  return (
    <dl className={cn('grid grid-cols-[minmax(5.5rem,auto)_1fr] gap-x-4 gap-y-2 text-sm', className)}>
      {show.map((f) => {
        const v = fields[f];
        const translated = isText(f) ? translations?.[f] : undefined;
        return (
          <div key={f} className="contents">
            <dt className="text-steel">{t(`fields.${f}`)}</dt>
            <dd className={cn('min-w-0 break-words', changed?.includes(f) && 'font-semibold')}>
              {v === undefined ? <span className="font-normal text-steel">{t('cleared')}</span>
                : f === 'quantity' ? <span className="data">{format.number(v as number)}</span>
                : f === 'targetPrice' ? <Money amount={fields.targetPrice!.amount} currency={fields.targetPrice!.currency} />
                : f === 'deliverBy' ? <span className="data">{formatTime(`${v as string}T00:00:00Z`, 'date', locale, 'UTC')}</span>
                : <span className="whitespace-pre-wrap">{translated ?? (v as string)}</span>}
              {translated && translated !== v && <span className="mt-0.5 block text-xs font-normal whitespace-pre-wrap text-steel">{v as string}</span>}
              {isText(f) && !translated && !!v && ![null, locale].includes(detectLocale(v as string)) && <span className="mt-0.5 block text-xs font-normal text-steel">{chat('unavailable')}</span>}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}
