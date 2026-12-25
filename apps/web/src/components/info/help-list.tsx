'use client';
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';
import { matches } from './help-items';

export interface HelpEntry { id: string; question: string; text: string; answer: ReactNode }
export interface HelpGroup { id: string; title: string; items: HelpEntry[] }
interface Words { search: string; placeholder: string; go: string; clear: string; noneBody: string; count: Record<number, string>; none: string }

/**
 * Search and answers. The server has already filtered by `?find=`, so the form, the list and the
 * folding answers all work without script. With it, the list follows the typing.
 */
export function HelpList({ groups, initial, words }: { groups: HelpGroup[]; initial: string; words: Words }) {
  const [q, setQ] = useState(initial);
  const shown = useMemo(() => groups.map((g) => ({ ...g, items: q.trim() ? g.items.filter((i) => matches(`${i.question} ${i.text}`, q)) : g.items })).filter((g) => g.items.length), [groups, q]);
  const total = shown.reduce((n, g) => n + g.items.length, 0);

  // A link to one answer opens it.
  useEffect(() => {
    const reveal = () => {
      const el = document.getElementById(decodeURIComponent(window.location.hash.slice(1)));
      if (el instanceof HTMLDetailsElement) { el.open = true; el.scrollIntoView(); }
    };
    reveal();
    window.addEventListener('hashchange', reveal);
    return () => window.removeEventListener('hashchange', reveal);
  }, []);

  const keep = (value: string) => window.history.replaceState(null, '', value.trim() ? `?find=${encodeURIComponent(value.trim())}` : window.location.pathname);
  const submit = (e: FormEvent) => { e.preventDefault(); keep(q); };
  const clear = () => { setQ(''); keep(''); document.getElementById('help-q')?.focus(); };

  return (
    <>
      <form role="search" method="get" onSubmit={submit} className="flex max-w-xl gap-2">
        <Input id="help-q" name="find" type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label={words.search} placeholder={words.placeholder} maxLength={80} autoComplete="off" />
        <Button type="submit" variant="secondary" icon={<Search className="size-4" aria-hidden />}>{words.go}</Button>
      </form>
      <p role="status" className={q.trim() ? 'mt-3 text-sm text-steel' : 'sr-only'}>{q.trim() ? (total ? words.count[total] : words.none.replace('\u0000', q.trim())) : ''}</p>
      {q.trim() && <Button variant="quiet" size="sm" className="mt-1 -ml-3 h-10" onClick={clear}>{words.clear}</Button>}
      {!total && <p className="mt-2">{words.noneBody}</p>}

      <div className="mt-10 flex flex-col gap-12">
        {shown.map((g) => (
          <section key={g.id} aria-labelledby={g.id} className="grid gap-x-12 gap-y-3 lg:grid-cols-[14rem_minmax(0,1fr)]">
            <h2 id={g.id} className="text-lg lg:pt-3">{g.title}</h2>
            <div className="border-t">
              {g.items.map((i) => (
                <details key={i.id} id={i.id} open={(q.trim() !== '' && total <= 3) || undefined} className="group border-b">
                  <summary className="flex min-h-13 items-center justify-between gap-6 py-3 font-medium hover:text-navy [&::-webkit-details-marker]:hidden">
                    {i.question}<ChevronDown className="size-5 shrink-0 text-steel transition-transform group-open:rotate-180" aria-hidden />
                  </summary>
                  <div className="pb-5">{i.answer}</div>
                </details>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
