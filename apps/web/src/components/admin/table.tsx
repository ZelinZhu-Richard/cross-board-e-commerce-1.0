import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

/**
 * A table that becomes one block per row on a narrow screen, where each value carries its own label.
 * The roles are written out because changing `display` takes a table's meaning away in some browsers.
 */
export function Table({ label, head, actions, children }: { label: string; head: string[]; /** The last column holds buttons at the right edge. */ actions?: boolean; children: ReactNode }) {
  return (
    <table role="table" aria-label={label} className="data w-full border-t text-sm max-lg:block">
      <thead role="rowgroup" className="max-lg:sr-only">
        <tr role="row">{head.map((h, i) => <th key={i} role="columnheader" scope="col" className={cn('border-b py-2.5 pr-5 text-left font-medium text-steel last:pr-0', actions && 'last:text-right')}>{h}</th>)}</tr>
      </thead>
      <tbody role="rowgroup" className="max-lg:block">{children}</tbody>
    </table>
  );
}
export const Row = ({ children, className }: { children: ReactNode; className?: string }) => <tr role="row" className={cn('border-b lg:align-middle max-lg:block max-lg:py-4', className)}>{children}</tr>;
export function Cell({ label, children, className }: { label?: string; children: ReactNode; className?: string }) {
  return (
    <td role="cell" className={cn('min-w-0 py-2.5 pr-5 last:pr-0 max-lg:flex max-lg:items-baseline max-lg:justify-between max-lg:gap-6 max-lg:py-1 max-lg:pr-0', className)}>
      {label && <span aria-hidden className="shrink-0 text-steel lg:hidden">{label}</span>}
      {label ? <span className="min-w-0 max-lg:text-right">{children}</span> : children}
    </td>
  );
}
