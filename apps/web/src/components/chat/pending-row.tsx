'use client';
import { CircleAlert, Clock3, FileText } from 'lucide-react';
import { useTranslations } from 'next-intl';
import type { FileView } from '@zelo/shared';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { Files } from './cards';
import { lostFiles, type Pending } from './pending-store';

export const uploading = (p: Pending) => p.state !== 'failed' && p.files.some((f) => !f.view);

/** A message that is not with the server yet, and what becomes of it. */
export function PendingRow({ p, onRetry, onEdit, onDiscard }: { p: Pending; onRetry: () => void; onEdit: () => void; onDiscard: () => void }) {
  const t = useTranslations('chat');
  const text = p.input.text ?? p.input.sampleRequest?.note;
  const lost = lostFiles(p);
  const failed = p.state === 'failed';
  const small = 'min-h-10 px-2 text-xs';
  return (
    <article className="mt-2 flex max-w-[92%] flex-col items-end self-end md:max-w-[80%]">
      <div className={cn('flex max-w-full flex-col gap-2 rounded-lg rounded-br-sm bg-navy-tint px-4 py-2.5', !failed && 'opacity-70')}>
        <Files files={p.files.flatMap((f): FileView[] => (f.view ? [f.view] : []))} />
        {p.files.filter((f) => !f.view).map((f) => <p key={f.key} className="flex items-center gap-2 text-sm"><FileText className="size-4 shrink-0 text-navy" aria-hidden /><span className="truncate">{f.name}</span></p>)}
        {text && <p className="break-words whitespace-pre-wrap">{text}</p>}
      </div>
      <div className={cn('mt-1 flex flex-wrap items-center justify-end gap-x-1 text-xs', failed ? 'text-alert' : 'text-steel')}>
        <span className="flex items-start gap-1">{failed ? <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden /> : <Clock3 className="mt-0.5 size-3.5 shrink-0" aria-hidden />}{failed ? (lost.length ? t('fileLost', { name: lost[0]!.name }) : t('notSent')) : uploading(p) ? t('uploading') : t(p.state)}</span>
        {failed && !lost.length && <Button size="sm" variant="quiet" className={small} onClick={onRetry}>{t('tryAgain')}</Button>}
        {failed && (p.input.text || p.files.length > 0) && <Button size="sm" variant="quiet" className={small} onClick={onEdit}>{t('edit')}</Button>}
        {(failed || uploading(p)) && <Button size="sm" variant="quiet" className={small} onClick={onDiscard}>{t('discard')}</Button>}
      </div>
    </article>
  );
}
