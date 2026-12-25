import { ChevronDown } from 'lucide-react';

export interface TocItem { id: string; text: string }
const Items = ({ items }: { items: TocItem[] }) => (
  <ul>{items.map((i) => <li key={i.id}><a href={`#${i.id}`} className="flex min-h-10 items-center rounded-sm py-1.5 text-sm text-steel hover:text-navy hover:underline">{i.text}</a></li>)}</ul>
);

/** Beside the text on a wide screen, folded away above it on a narrow one. Works without script. */
export function Toc({ label, items }: { label: string; items: TocItem[] }) {
  return (
    <>
      <nav aria-label={label} className="sticky top-32 hidden max-h-[calc(100dvh-9rem)] self-start overflow-y-auto lg:block">
        <p className="pb-1 text-sm font-medium">{label}</p>
        <Items items={items} />
      </nav>
      <details className="group border-y lg:hidden">
        <summary className="flex min-h-12 items-center justify-between gap-3 text-sm font-medium [&::-webkit-details-marker]:hidden">{label}<ChevronDown className="size-4 text-steel transition-transform group-open:rotate-180" aria-hidden /></summary>
        <nav aria-label={label} className="pb-3"><Items items={items} /></nav>
      </details>
    </>
  );
}
