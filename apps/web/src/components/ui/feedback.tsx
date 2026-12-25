'use client';
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { CircleAlert, CircleCheck, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { ApiFailure } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Button } from './button';

export const Skeleton = ({ className }: { className?: string }) => <div aria-hidden className={cn('animate-pulse rounded-md bg-navy-tint', className)} />;

/** Says what belongs here and offers the way to fill it. */
/** `heading` when this is all the page has to say. */
export function EmptyState({ title, body, action, className, heading }: { heading?: boolean; title: string; body?: string; action?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-col items-start gap-3 rounded-lg bg-mist px-6 py-10 md:px-10', className)}>
      {heading ? <h1 className="text-2xl font-semibold">{title}</h1> : <p className="text-lg font-semibold">{title}</p>}
      {body && <p className="max-w-prose text-steel">{body}</p>}
      {action}
    </div>
  );
}

/** Turns any thrown value into a sentence in the reader's language. */
export function useErrorText() {
  const t = useTranslations('common.errors');
  return useCallback(
    (e: unknown): string => {
      if (e instanceof ApiFailure) {
        if (e.status === 0) return t('NETWORK');
        return t.has(e.code) ? t(e.code) : t('INTERNAL');
      }
      return t('INTERNAL');
    },
    [t],
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const text = useErrorText();
  const t = useTranslations('common');
  return (
    <div role="alert" className="flex flex-col items-start gap-3 rounded-lg bg-alert-tint px-6 py-6">
      <p className="font-medium text-alert">{text(error)}</p>
      {onRetry && <Button variant="secondary" size="sm" onClick={onRetry}>{t('tryAgain')}</Button>}
    </div>
  );
}

type Toast = { id: number; tone: 'ok' | 'alert'; text: string };
const ToastContext = createContext<{ ok: (text: string) => void; fail: (e: unknown) => void } | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(1);
  const errorText = useErrorText();
  const t = useTranslations('common');
  const drop = useCallback((id: number) => setToasts((list) => list.filter((x) => x.id !== id)), []);
  const push = useCallback((tone: Toast['tone'], text: string) => {
    const id = next.current++;
    setToasts((list) => [...list.slice(-2), { id, tone, text }]);
    setTimeout(() => drop(id), tone === 'ok' ? 4000 : 8000);
  }, [drop]);
  const value = useMemo(() => ({ ok: (text: string) => push('ok', text), fail: (e: unknown) => push('alert', typeof e === 'string' ? e : errorText(e)) }), [push, errorText]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* At the top: bars with the page's main buttons stick to the bottom. */}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-4 top-20 z-[60] flex flex-col items-center gap-2 md:items-end">
        {toasts.map((x) => (
          <div key={x.id} className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-md bg-ink py-3 pr-2 pl-4 text-sm text-white shadow-float">
            {x.tone === 'ok' ? <CircleCheck className="mt-0.5 size-4.5 shrink-0" aria-hidden /> : <CircleAlert className="mt-0.5 size-4.5 shrink-0" aria-hidden />}
            <p className="flex-1">{x.text}</p>
            <button aria-label={t('close')} onClick={() => drop(x.id)} className="-my-1 grid size-8 place-items-center rounded-sm hover:bg-navy"><X className="size-4" aria-hidden /></button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast needs ToastProvider');
  return ctx;
}
