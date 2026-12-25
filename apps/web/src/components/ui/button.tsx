import { type ComponentProps, type ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';
import { Slot } from 'radix-ui';
import { cn } from '@/lib/cn';

const VARIANTS = {
  primary: 'bg-navy text-white hover:bg-navy-deep',
  secondary: 'bg-white text-ink border border-line-strong hover:border-navy hover:bg-mist',
  quiet: 'text-navy hover:bg-navy-tint',
  danger: 'bg-white text-alert border border-alert hover:bg-alert-tint',
} as const;
const SIZES = { sm: 'h-9 px-3 text-sm gap-1.5', md: 'h-11 px-4 text-base gap-2', lg: 'h-13 px-6 text-lg gap-2.5' } as const;

export interface ButtonProps extends ComponentProps<'button'> {
  variant?: keyof typeof VARIANTS;
  size?: keyof typeof SIZES;
  /** Shows a spinner and blocks a second press. The button stays focusable, so the keyboard keeps its place. */
  busy?: boolean;
  /** Style a link as a button: <Button asChild><Link .../></Button> */
  asChild?: boolean;
  icon?: ReactNode;
}

export function Button({ variant = 'primary', size = 'md', busy, asChild, icon, className, children, disabled, type, onClick, ...rest }: ButtonProps) {
  const cls = cn(
    'inline-flex shrink-0 items-center justify-center rounded-md font-medium whitespace-nowrap transition-colors duration-150 select-none disabled:opacity-55 aria-disabled:opacity-55',
    VARIANTS[variant],
    SIZES[size],
    className,
  );
  if (asChild) return <Slot.Root className={cls} onClick={onClick} {...rest}>{children}</Slot.Root>;
  return (
    <button type={type ?? 'button'} className={cls} disabled={disabled} aria-disabled={busy || undefined} aria-busy={busy || undefined} onClick={busy ? (e) => e.preventDefault() : onClick} {...rest}>
      {busy ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  );
}

/** Square button with only an icon. The label is required: it is the accessible name and the tooltip. */
export function IconButton({ label, className, children, type, ...rest }: ComponentProps<'button'> & { label: string }) {
  return (
    <button
      type={type ?? 'button'}
      aria-label={label}
      title={label}
      className={cn('inline-flex size-11 shrink-0 items-center justify-center rounded-md text-ink transition-colors hover:bg-navy-tint disabled:opacity-50', className)}
      {...rest}
    >
      {children}
    </button>
  );
}
