import type { ReactNode } from 'react';

export const ADMIN_TITLE_ID = 'admin-title';
/** Takes the focus when the button a person just used is gone. */
export function AdminHeading({ title, body, children }: { title: string; body?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-6">
      <h1 id={ADMIN_TITLE_ID} tabIndex={-1} className="text-xl outline-none">{title}</h1>
      {body && <p className="mt-1.5 max-w-prose text-sm text-steel">{body}</p>}
      {children}
    </div>
  );
}
