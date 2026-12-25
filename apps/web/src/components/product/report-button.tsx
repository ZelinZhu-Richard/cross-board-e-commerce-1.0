'use client';
import { useState, type FormEvent } from 'react';
import { Flag } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { REPORT_REASONS, type ReportInput } from '@zelo/shared';
import { usePathname, useRouter } from '@/i18n/routing';
import { ApiFailure, api } from '@/lib/api';
import { useMe } from '@/components/shell/preferences';
import { Button } from '@/components/ui/button';
import { useErrorText, useToast } from '@/components/ui/feedback';
import { Field, Select, Textarea } from '@/components/ui/field';
import { Dialog } from '@/components/ui/overlay';
import { cn } from '@/lib/cn';
import { useReturnFocus } from './use-return-focus';

/** Tells the platform team about a listing, a company or a review. */
export function ReportButton({ type, id, ownerId, className }: { type: ReportInput['targetType']; id: string; ownerId?: string; className?: string }) {
  const t = useTranslations('product.report');
  const common = useTranslations('common');
  const me = useMe();
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const errorText = useErrorText();
  const [open, setOpen] = useState(false);
  useReturnFocus(open);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ general: string; fields: Record<string, string> } | null>(null);
  // Nobody needs to report their own company.
  if (ownerId && me?.org?.id === ownerId) return null;
  const label = t(type === 'PRODUCT' ? 'product' : type === 'SUPPLIER' ? 'supplier' : type === 'MESSAGE' ? 'message' : 'review');
  const start = () => {
    if (!me) { router.push(`/login?next=${encodeURIComponent(pathname + window.location.search)}`); return; }
    setError(null);
    setOpen(true);
  };
  const send = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const body: ReportInput = { targetType: type, targetId: id, reason: data.get('reason') as ReportInput['reason'], detail: String(data.get('detail') ?? '').trim() || undefined };
    setBusy(true);
    setError(null);
    try { await api.post('/reports', body); setOpen(false); toast.ok(t('sent')); } catch (x) { setError({ general: errorText(x), fields: x instanceof ApiFailure ? (x.fields ?? {}) : {} }); } finally { setBusy(false); }
  };
  return (
    <>
      <button type="button" onClick={start} aria-label={type === 'MESSAGE' ? label : undefined} title={type === 'MESSAGE' ? label : undefined} className={cn('inline-flex min-h-10 items-center gap-1.5 text-sm text-steel underline-offset-4 hover:text-ink hover:underline', className)}><Flag className={type === 'MESSAGE' ? 'size-4' : 'size-3.5'} aria-hidden />{type !== 'MESSAGE' && label}</button>
      <Dialog open={open} onOpenChange={setOpen} title={label} description={t(type === 'MESSAGE' ? 'messageBody' : 'body')}>
        <form onSubmit={(e) => void send(e)} className="flex flex-col gap-5">
          <Field label={t('reason')} error={error?.fields.reason}><Select name="reason" defaultValue="" required><option value="" disabled />{REPORT_REASONS.map((r) => <option key={r} value={r}>{t(`reasons.${r}`)}</option>)}</Select></Field>
          <Field label={t('detail')} optional={common('optional')} error={error?.fields.detail}><Textarea name="detail" maxLength={1000} rows={4} /></Field>
          {error && <p role="alert" className="text-sm font-medium text-alert">{error.general}</p>}
          <div className="flex flex-wrap justify-end gap-2"><Button variant="quiet" onClick={() => setOpen(false)}>{common('cancel')}</Button><Button type="submit" busy={busy}>{t('send')}</Button></div>
        </form>
      </Dialog>
    </>
  );
}
