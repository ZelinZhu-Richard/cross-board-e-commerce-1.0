'use client';
import { createContext, useContext, useState, type ReactNode } from 'react';
import type { Figure } from '@zelo/shared';

/** Which figure is pointed at, shared by a message's original and its translation. */
const Lit = createContext<{ lit: string | null; setLit: (k: string | null) => void }>({ lit: null, setLit: () => undefined });
export function FigureLink({ children }: { children: ReactNode }) {
  const [lit, setLit] = useState<string | null>(null);
  return <Lit.Provider value={{ lit, setLit }}>{children}</Lit.Provider>;
}

const URL_RE = /(https?:\/\/[^\s<>"'）】]+)/g;
function Words({ children }: { children: string }) {
  return children.split(URL_RE).map((part, i) => (i % 2 ? <a key={i} href={part} target="_blank" rel="noopener noreferrer nofollow ugc" className="underline underline-offset-2">{part}</a> : part));
}

/** Text with its checked figures marked. Pointing at one lights up the same figure in the other language. */
export function FigureText({ text, figures, bad }: { text: string; figures: Figure[]; bad?: Set<string> }) {
  const { lit, setLit } = useContext(Lit);
  const parts: ReactNode[] = [];
  let at = 0;
  for (const f of figures) {
    if (f.start < at || text.slice(f.start, f.end) !== f.raw) continue;
    // "One more question" is not a quantity worth marking, unless the check failed on it.
    if (f.key === 'number:1' && !/\d/.test(f.raw) && !bad?.has(f.key)) continue;
    if (f.start > at) parts.push(<Words key={`t${at}`}>{text.slice(at, f.start)}</Words>);
    parts.push(
      <span key={`f${f.start}`} className="fig" data-lit={lit === f.key} data-bad={bad?.has(f.key) || undefined} onPointerEnter={() => setLit(f.key)} onPointerLeave={() => setLit(null)} onClick={() => setLit(lit === f.key ? null : f.key)}>{f.raw}</span>,
    );
    at = f.end;
  }
  if (at < text.length) parts.push(<Words key={`t${at}`}>{text.slice(at)}</Words>);
  return <span className="break-words whitespace-pre-wrap">{parts}</span>;
}
