'use client';
import { useTransition, type FormEvent } from 'react';
import { Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { usePathname, useRouter } from '@/i18n/routing';
import { toQuery } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';

/** Search kept in the address, so a result can be sent to a colleague. Also works as a plain form. */
export function AdminSearch({ q, label, placeholder }: { q: string; label: string; placeholder: string }) {
  const t = useTranslations('admin.search');
  const router = useRouter();
  const pathname = usePathname();
  const [busy, start] = useTransition();
  const go = (value: string) => start(() => router.push(`${pathname}${toQuery({ find: value })}`));
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); go(String(new FormData(e.currentTarget).get('find') ?? '').trim()); };
  return (
    <form role="search" method="get" aria-label={label} onSubmit={submit} className="mt-4 flex max-w-xl flex-wrap gap-2">
      <Input key={q} name="find" type="search" defaultValue={q} maxLength={100} aria-label={label} placeholder={placeholder} className="min-w-0 flex-1" />
      <Button type="submit" variant="secondary" busy={busy} icon={<Search className="size-4" aria-hidden />}>{t('go')}</Button>
      {q && <Button variant="quiet" onClick={() => go('')}>{t('clear')}</Button>}
    </form>
  );
}
