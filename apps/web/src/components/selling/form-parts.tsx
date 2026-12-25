'use client';
import { type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { LOCALE_META, type Locale } from '@zelo/shared';
import { readerFirst } from '@/lib/locales';
import { Field, Input, Textarea } from '@/components/ui/field';

/** One part of a long form. The id is what checklists and other pages link to. */
export function Section({ id, title, body, aside, children }: { id: string; title: string; body?: ReactNode; aside?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-32 border-t py-10 first:border-t-0 first:pt-0">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div><h2 id={`${id}-title`} className="text-lg">{title}</h2>{body && <p className="mt-1 max-w-prose text-sm text-steel">{body}</p>}</div>
        {aside}
      </div>
      {children}
    </section>
  );
}
export const Trouble = ({ children }: { children: ReactNode }) => <p role="alert" className="text-xs font-medium text-alert">{children}</p>;

/** The same field in both languages, next to each other, the writer's own first. */
export function LanguagePair({ label, value, onChange, error, hint, rows, maxLength, optional, disabled, placeholder, extra }: {
  label: string; value: Record<Locale, string>; onChange: (locale: Locale, text: string) => void; error?: string | null; hint?: string; rows?: number; maxLength: number; optional?: boolean; disabled?: boolean; placeholder?: string; extra?: (locale: Locale) => ReactNode;
}) {
  const c = useTranslations('common');
  const locale = useLocale();
  const order = readerFirst(locale);
  // The complaint is about both together, so it sits on the first empty one.
  const bad = error ? (order.find((l) => !value[l].trim()) ?? order[0]) : null;
  return (
    <div className="grid gap-x-6 gap-y-4 md:grid-cols-2">
      {order.map((l) => (
        <div key={l} className="flex flex-col gap-2">
          <Field className="flex-1" label={<>{label} <span className="ml-1 font-normal text-steel">{c(`languageNames.${l}`)}</span></>} optional={optional ? c('optional') : undefined} hint={hint} error={bad === l ? error : null}>
            {rows ? <Textarea lang={LOCALE_META[l].bcp47} rows={rows} className="flex-1" maxLength={maxLength} disabled={disabled} value={value[l]} onChange={(e) => onChange(l, e.target.value)} />
              : <Input lang={LOCALE_META[l].bcp47} maxLength={maxLength} disabled={disabled} placeholder={l === locale ? placeholder : undefined} value={value[l]} onChange={(e) => onChange(l, e.target.value)} />}
          </Field>
          {extra?.(l)}
        </div>
      ))}
    </div>
  );
}
