import type { ReactNode } from 'react';

/** One part of the settings page. The id is part of the address, so other pages can link to it. */
export function Section({ id, title, body, action, children }: { id: string; title: string; body?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-32">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div><h2 id={`${id}-title`} className="text-lg">{title}</h2>{body && <p className="mt-1 max-w-prose text-sm text-steel">{body}</p>}</div>
        {action}
      </div>
      {children}
    </section>
  );
}
