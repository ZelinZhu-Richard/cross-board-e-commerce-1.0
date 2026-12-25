import { type ReactNode } from 'react';
import { BadgeCheck, Star } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { pickText, type Locale, type LocalizedText } from '@zelo/shared';
import { cn } from '@/lib/cn';

const TONES = { neutral: 'bg-navy-tint text-navy', ok: 'bg-ok-tint text-ok', alert: 'bg-alert-tint text-alert', figure: 'bg-brass-tint text-brass', solid: 'bg-navy text-white' } as const;
export const Badge = ({ tone = 'neutral', className, children }: { tone?: keyof typeof TONES; className?: string; children: ReactNode }) => (
  <span className={cn('inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-xs font-medium whitespace-nowrap', TONES[tone], className)}>{children}</span>
);

/** Text stored in several languages, in the reader's language when we have it. */
export function T({ text, fallback = '' }: { text: LocalizedText | null | undefined; fallback?: string }) {
  const locale = useLocale() as Locale;
  const value = pickText(text, locale) || fallback;
  const lang = text && !text[locale] ? (Object.keys(text).find((k) => text[k as Locale] === value) ?? undefined) : undefined;
  return lang ? <span lang={lang === 'zh' ? 'zh-Hans' : lang}>{value}</span> : <>{value}</>;
}

export function Verified({ className }: { className?: string }) {
  const t = useTranslations('common');
  return (
    <span className={cn('inline-flex items-center gap-1 text-xs font-medium text-ok', className)}>
      <BadgeCheck className="size-4" aria-hidden />{t('verified')}
    </span>
  );
}

export function Rating({ value, count }: { value: number; count: number }) {
  const t = useTranslations('common');
  if (!count) return <span className="text-xs text-steel">{t('noReviews')}</span>;
  return (
    <span className="inline-flex items-center gap-1 text-xs" role="img" aria-label={t('ratingLabel', { value: value.toFixed(1), count })}>
      <Star className="size-3.5 fill-ink text-ink" aria-hidden /><span className="font-medium">{value.toFixed(1)}</span><span className="text-steel">({count})</span>
    </span>
  );
}

/** For pictures too small for the whole label. The parent is `relative`. */
export function AiMark({ className }: { className?: string }) {
  const t = useTranslations('common');
  return <span title={t('aiImageHint')} className={cn('absolute bottom-0.5 left-0.5 rounded-sm bg-white px-1 text-xs leading-tight font-medium text-navy', className)}><span aria-hidden>{t('aiShort')}</span><span className="sr-only">{t('aiImage')}</span></span>;
}

/** For a company that is an example, wherever a buyer meets it. */
export function DemoBadge({ className }: { className?: string }) {
  const t = useTranslations('common');
  return <span title={t('demoHint')} className={cn('inline-flex', className)}><Badge>{t('demo')}</Badge></span>;
}

/** Company initials on navy, used until a logo is uploaded. */
export function OrgMark({ name, logoUrl, logoIsAi, className }: { name: string; logoUrl?: string | null; logoIsAi?: boolean; className?: string }) {
  if (logoUrl) {
    const logo = <img src={logoUrl} alt="" className={cn('size-11 rounded-md border object-cover', className)} />;
    return logoIsAi ? <span className="relative inline-block shrink-0">{logo}<AiMark /></span> : logo;
  }
  const initials = /\p{Script=Han}/u.test(name) ? name.slice(0, 1) : name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return <span aria-hidden className={cn('inline-grid size-11 shrink-0 place-items-center rounded-md bg-navy text-sm font-semibold text-white', className)}>{initials}</span>;
}

export function PageHeading({ title, body, actions }: { title: ReactNode; body?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl">{title}</h1>
        {body && <p className="mt-2 max-w-prose text-steel">{body}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
