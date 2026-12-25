import { Fragment } from 'react';
import { Link } from '@/i18n/routing';
import { cn } from '@/lib/cn';
import { parseInline, parseProse, type Inline } from './prose-parse';

export const textLink = 'font-medium text-navy underline decoration-line-strong underline-offset-4 hover:decoration-navy';

function Words({ items }: { items: Inline[] }) {
  return items.map((i, n) => (
    <Fragment key={n}>
      {i.kind === 'text' ? i.text : i.kind === 'link' ? <Link href={i.href} className={textLink}>{i.text}</Link> : <mark className="rounded-sm bg-navy-tint px-1 py-0.5 text-ink [box-decoration-break:clone]">{i.text}</mark>}
    </Fragment>
  ));
}
export const InlineProse = ({ text }: { text: string }) => <Words items={parseInline(text)} />;

/** Long text from the message files: paragraphs, lists, links and passages that still have to be filled in. */
export function Prose({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cn('flex max-w-[68ch] flex-col gap-3 [overflow-wrap:anywhere]', className)}>
      {parseProse(text).map((b, n) => (b.kind === 'p'
        ? <p key={n}><Words items={b.items} /></p>
        : <ul key={n} className="flex list-disc flex-col gap-2 pl-5 marker:text-steel">{b.items.map((x, k) => <li key={k} className="pl-1"><Words items={x} /></li>)}</ul>))}
    </div>
  );
}
