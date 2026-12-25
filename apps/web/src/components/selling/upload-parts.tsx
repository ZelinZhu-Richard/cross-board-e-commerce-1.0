'use client';
import { useRef, useState, type DragEvent, type ReactNode } from 'react';
import { ImagePlus, LoaderCircle, X } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { PICTURE_ACCEPT } from '@zelo/shared';
import { cn } from '@/lib/cn';
import { Button, IconButton, type ButtonProps } from '@/components/ui/button';
import { useErrorText } from '@/components/ui/feedback';
import type { Uploads } from './use-uploads';

/** A button that opens the file chooser. */
export function PickButton({ onFiles, multiple, children, ...button }: { onFiles: (files: File[]) => void; multiple?: boolean; children: ReactNode } & Omit<ButtonProps, 'onClick' | 'asChild'>) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={input} type="file" accept={PICTURE_ACCEPT} multiple={multiple} hidden tabIndex={-1} onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ''; if (files.length) onFiles(files); }} />
      <Button variant="secondary" icon={<ImagePlus className="size-4.5" aria-hidden />} {...button} onClick={() => input.current?.click()}>{children}</Button>
    </>
  );
}

/** Lets files be dropped anywhere on what it wraps. */
export function DropArea({ onFiles, disabled, className, children }: { onFiles: (files: File[]) => void; disabled?: boolean; className?: string; children: ReactNode }) {
  const [over, setOver] = useState(false);
  const isFiles = (e: DragEvent) => !disabled && e.dataTransfer.types.includes('Files');
  return (
    <div onDragOver={(e) => { if (isFiles(e)) { e.preventDefault(); setOver(true); } }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }} onDrop={(e) => { if (isFiles(e)) { e.preventDefault(); setOver(false); onFiles([...e.dataTransfer.files]); } }}
      className={cn('rounded-lg', over && 'outline-2 outline-offset-4 outline-navy', className)}>{children}</div>
  );
}

/** How far the batch is, and each file that did not make it with the reason and a way to try again. */
export function UploadStatus({ uploads: u }: { uploads: Uploads }) {
  const t = useTranslations('selling.photos');
  const c = useTranslations('common');
  const text = useErrorText();
  const failed = u.items.filter((x) => x.state === 'failed');
  return (
    <div className="flex flex-col gap-2 empty:hidden">
      <div aria-live="polite" className="empty:hidden">
        {u.active && u.batch.total > 0 && (
          <div className="flex items-center gap-3 text-sm">
            <LoaderCircle className="size-4 animate-spin text-navy" aria-hidden /><span>{t('uploading', { done: u.batch.done, total: u.batch.total })}</span>
            <progress className="h-1.5 max-w-48 flex-1 accent-navy" max={u.batch.total} value={u.batch.done} aria-hidden />
          </div>
        )}
      </div>
      {failed.map((x) => (
        <div key={x.key} role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-alert-tint py-1.5 pr-1.5 pl-3 text-sm">
          <img src={x.preview} alt="" className="size-9 rounded-sm object-cover" onError={(e) => { e.currentTarget.hidden = true; }} />
          <p className="min-w-0 flex-1 basis-48"><span className="font-medium break-all">{t('failed', { name: x.name })}</span> {text(x.error)}</p>
          <Button size="sm" variant="quiet" className="h-10" onClick={() => u.retry(x)}>{c('tryAgain')}</Button>
          <IconButton label={t('dismiss')} className="size-10" onClick={() => u.drop(x)}><X className="size-4.5" /></IconButton>
        </div>
      ))}
    </div>
  );
}
