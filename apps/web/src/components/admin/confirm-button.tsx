'use client';
import { useId, useLayoutEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/routing';
import { ApiFailure } from '@/lib/api';
import { Button, type ButtonProps } from '@/components/ui/button';
import { useErrorText, useToast } from '@/components/ui/feedback';
import { Field, Textarea } from '@/components/ui/field';
import { Dialog } from '@/components/ui/overlay';
import { ADMIN_TITLE_ID } from './heading';

interface Props {
  /** On the button. `about` names the target for people who hear the page. */
  label: string;
  about: string;
  variant?: ButtonProps['variant'];
  /** Takes something away from someone. Said in red where it is decided, not on every row. */
  danger?: boolean;
  /** In the dialog. The title names the target. */
  title: string;
  confirm: string;
  children?: ReactNode;
  note?: { label: string; hint: string; required?: string };
  run: (note: string) => Promise<unknown>;
  done: string;
}

/** A button for a consequential action: it always asks first, says who or what it touches, and shows the page anew after. */
export function ConfirmButton({ label, about, variant = 'secondary', danger, title, confirm, children, note, run, done }: Props) {
  const c = useTranslations('common');
  const toast = useToast();
  const errorText = useErrorText();
  const router = useRouter();
  const [refreshing, refresh] = useTransition();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const form = useId();

  // The action can remove this very button. Without this the keyboard would start again at the top of the page.
  useLayoutEffect(() => {
    const node = button.current;
    return () => { if (node && document.activeElement === node) document.getElementById(ADMIN_TITLE_ID)?.focus(); };
  }, []);

  const change = (next: boolean) => {
    if (busy) return;
    setOpen(next);
    if (next) { setText(''); setError(null); setProblem(null); }
    // The dialog has no trigger of its own, so the way back is made here.
    else setTimeout(() => button.current?.focus());
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (note?.required && !text.trim()) { setError(note.required); return; }
    setBusy(true);
    setError(null);
    setProblem(null);
    try {
      await run(text.trim());
      toast.ok(done);
      setOpen(false);
      setTimeout(() => button.current?.focus());
      refresh(() => router.refresh());
    } catch (x) {
      const field = x instanceof ApiFailure ? (x.fields?.note ?? x.fields?.reason) : undefined;
      if (field) setError(errorText(x)); else setProblem(errorText(x));
      // What is on screen may be old, so the row behind the dialog is read again.
      if (x instanceof ApiFailure && (x.status === 404 || x.status === 409)) refresh(() => router.refresh());
    } finally { setBusy(false); }
  };

  return (
    <>
      <Button ref={button} size="sm" className="h-10" variant={variant} aria-busy={refreshing || undefined} aria-label={about} onClick={() => !refreshing && change(true)}>{label}</Button>
      <Dialog open={open} onOpenChange={change} title={title} footer={
        <><Button variant="quiet" disabled={busy} onClick={() => change(false)}>{c('cancel')}</Button><Button type="submit" form={form} variant={danger ? 'danger' : 'primary'} busy={busy}>{confirm}</Button></>
      }>
        <form id={form} noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-4">
          {problem && <p role="alert" className="rounded-md bg-alert-tint px-3 py-2 text-sm text-alert">{problem}</p>}
          {children}
          {note && <Field label={note.label} hint={note.hint} error={error} optional={note.required ? undefined : c('optional')}><Textarea name="note" rows={3} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} /></Field>}
        </form>
      </Dialog>
    </>
  );
}
