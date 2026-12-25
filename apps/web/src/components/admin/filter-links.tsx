import { Link } from '@/i18n/routing';

/** One choice at a time, each with its own address. */
export function FilterLinks({ label, current, items }: { label: string; current: string; items: { key: string; href: string; text: string }[] }) {
  return (
    <nav aria-label={label} className="mt-4 -ml-3 flex flex-wrap gap-1">
      {items.map((i) => (
        <Link key={i.key} href={i.href} aria-current={i.key === current ? 'true' : undefined} className="flex min-h-10 items-center rounded-md px-3 text-sm font-medium text-steel transition-colors hover:text-ink aria-[current=true]:bg-navy-tint aria-[current=true]:text-navy">{i.text}</Link>
      ))}
    </nav>
  );
}
