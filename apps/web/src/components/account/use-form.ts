'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { ApiFailure } from '@/lib/api';
import { useErrorText } from '@/components/ui/feedback';

interface Checker { safeParse: (v: unknown) => { success: boolean; error?: { issues: { path: PropertyKey[]; code?: string }[] } } }
/** Which fields the shared schema refuses. The server runs the same schema, so both agree. */
export function refused(schema: Checker, value: unknown): Record<string, string> {
  const issues = schema.safeParse(value).error?.issues ?? [];
  return Object.fromEntries(issues.map((i) => { const f = String(i.path[0] ?? ''); return [f, i.code === 'too_big' ? 'tooLong' : f]; }).filter(([f]) => f));
}

/**
 * One form: errors sit next to their fields in the reader's language, the first wrong field gets the
 * focus, and an error goes away once its field is edited. Errors are keys in account.wrong.
 */
export function useForm() {
  const t = useTranslations('account.wrong');
  const errorText = useErrorText();
  const form = useRef<HTMLFormElement>(null);
  const [wrong, setWrong] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => { if (tries) form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(); }, [tries]);
  // A busy button is disabled, which drops the focus. Hand it to the message, or back to the button.
  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && !busy && document.activeElement === document.body) form.current?.querySelector<HTMLElement>('[data-failure], [type="submit"]')?.focus();
    wasBusy.current = busy;
  }, [busy]);
  const refuse = (fields: Record<string, string>) => { setWrong(fields); setFailure(null); setTries((n) => n + 1); };
  /** Runs `send` when nothing is wrong. Leave the button busy with `stay` when the page is about to change. */
  const submit = async (fields: Record<string, string>, send: () => Promise<unknown>, { stay = false } = {}) => {
    if (busy) return;
    if (Object.keys(fields).length) return refuse(fields);
    setWrong({}); setFailure(null); setBusy(true);
    try { await send(); if (!stay) setBusy(false); } catch (e) {
      setBusy(false);
      const known = e instanceof ApiFailure && e.fields ? Object.keys(e.fields).filter((f) => t.has(f)) : [];
      if (known.length) refuse(Object.fromEntries(known.map((f) => [f, e instanceof ApiFailure && e.code === 'EMAIL_TAKEN' ? 'taken' : f])));
      else setFailure(errorText(e));
    }
  };
  return {
    form, busy, failure, wrong, submit,
    error: (field: string) => { const key = wrong[field]; return key ? (t.has(key) ? t(key) : null) : null; },
    /** Spread on the form element. A POST keeps typed passwords out of the address bar if a form is sent before the page is ready. */
    props: {
      ref: form, noValidate: true, method: 'post' as const,
      onInput: (e: FormEvent<HTMLFormElement>) => { const { name } = e.target as HTMLInputElement; if (wrong[name]) setWrong(({ [name]: _, ...rest }) => rest); },
    },
  };
}
export const read = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const data = new FormData(e.currentTarget);
  return (name: string) => String(data.get(name) ?? '').trim();
};
