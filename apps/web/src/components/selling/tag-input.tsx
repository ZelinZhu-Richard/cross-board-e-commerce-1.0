'use client';
import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Field, Input } from '@/components/ui/field';
import { IconButton } from '@/components/ui/button';

/** Short words as removable chips. Enter, a comma or leaving the field adds what was typed. */
export function TagInput({ label, hint, add, removeLabel, values, onChange, max, maxLength, placeholder, optional }: { label: string; hint?: string; add: string; removeLabel: (name: string) => string; values: string[]; onChange: (v: string[]) => void; max: number; maxLength: number; placeholder?: string; optional?: string }) {
  const [text, setText] = useState('');
  const commit = (raw: string) => {
    const out = [...values];
    for (const part of raw.split(/[,，、;；\n]/)) { const x = part.trim().slice(0, maxLength); if (x && out.length < max && !out.some((o) => o.toLowerCase() === x.toLowerCase())) out.push(x); }
    if (out.length !== values.length) onChange(out);
    setText('');
  };
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-start gap-2">
        <Field label={label} hint={hint} optional={optional} className="flex-1">
          <Input value={text} placeholder={placeholder} disabled={values.length >= max} onChange={(e) => (/[,，、;；]$/.test(e.target.value) ? commit(e.target.value) : setText(e.target.value))} onBlur={() => text.trim() && commit(text)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); commit(text); } }} />
        </Field>
        <IconButton label={add} className="mt-6.5 border border-line-strong" disabled={!text.trim()} onClick={() => commit(text)}><Plus className="size-5" /></IconButton>
      </div>
      {values.length > 0 && <Chips values={values} removeLabel={removeLabel} onRemove={(v) => onChange(values.filter((x) => x !== v))} />}
    </div>
  );
}
export const Chips = ({ values, nameOf = (v) => v, removeLabel, onRemove }: { values: string[]; nameOf?: (v: string) => string; removeLabel: (name: string) => string; onRemove: (v: string) => void }) => (
  <ul className="flex flex-wrap gap-2">
    {values.map((v) => <li key={v} className="inline-flex min-h-10 items-center rounded-md bg-navy-tint pl-3 text-sm">{nameOf(v)}<IconButton label={removeLabel(nameOf(v))} className="size-10" onClick={() => onRemove(v)}><X className="size-4" /></IconButton></li>)}
  </ul>
);
