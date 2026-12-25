import { cn } from '@/lib/cn';
import { OrgMark } from '@/components/ui/misc';
import { readableAccent } from './accent';

/** The company's sign: its logo, or its initials on its own color where they stay readable. */
export function StoreMark({ name, logoUrl, logoIsAi, accent, className }: { name: string; logoUrl: string | null; logoIsAi?: boolean; accent: string; className?: string }) {
  const color = readableAccent(accent);
  if (logoUrl || !color) return <OrgMark name={name} logoUrl={logoUrl} logoIsAi={logoIsAi} className={className} />;
  const initials = /\p{Script=Han}/u.test(name) ? name.slice(0, 1) : name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return <span aria-hidden style={{ background: color }} className={cn('inline-grid size-11 shrink-0 place-items-center rounded-md text-sm font-semibold text-white', className)}>{initials}</span>;
}
