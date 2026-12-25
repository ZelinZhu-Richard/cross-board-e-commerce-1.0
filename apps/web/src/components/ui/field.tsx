'use client';
import { cloneElement, useId, type ComponentProps, type ReactElement, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/cn';

const control =
  'w-full rounded-md border border-line-strong bg-white text-base text-ink placeholder:text-steel transition-colors hover:border-steel focus:border-navy focus:outline-2 focus:outline-offset-0 focus:outline-navy aria-invalid:border-alert disabled:bg-mist disabled:text-steel';

/** Label, hint and error wired to one control. */
export function Field({ label, hint, error, optional, className, children }: { label: ReactNode; hint?: ReactNode; error?: string | null; optional?: string; className?: string; children: ReactElement<{ id?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }> }) {
  const id = useId();
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
        {optional && <span className="ml-1.5 font-normal text-steel">{optional}</span>}
      </label>
      {cloneElement(children, { id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })}
      {hint && <div id={`${id}-hint`} className="text-xs text-steel">{hint}</div>}
      {error && <p id={`${id}-error`} role="alert" className="text-xs font-medium text-alert">{error}</p>}
    </div>
  );
}

export const Input = ({ className, ...p }: ComponentProps<'input'>) => <input className={cn(control, 'h-11 px-3', className)} {...p} />;
export const Textarea = ({ className, ...p }: ComponentProps<'textarea'>) => <textarea className={cn(control, 'min-h-24 px-3 py-2.5', className)} {...p} />;
export function Select({ className, children, ...p }: ComponentProps<'select'>) {
  return (
    <div className="relative">
      <select className={cn(control, 'h-11 appearance-none pr-9 pl-3', className)} {...p}>{children}</select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-steel" aria-hidden />
    </div>
  );
}
export function Checkbox({ label, className, ...p }: Omit<ComponentProps<'input'>, 'type'> & { label: ReactNode }) {
  return (
    <label className={cn('flex min-h-10 cursor-pointer items-center gap-2.5 text-sm', className)}>
      <input type="checkbox" className="size-4.5 shrink-0 accent-navy" {...p} />
      <span>{label}</span>
    </label>
  );
}
