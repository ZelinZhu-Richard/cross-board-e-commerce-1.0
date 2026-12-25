import type { ReactNode } from 'react';
import { setRequestLocale } from 'next-intl/server';
import { getOverview, requireAdmin } from '@/components/admin/data';
import { AdminNav } from '@/components/admin/nav';

export default async function AdminLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  setRequestLocale((await params).locale);
  await requireAdmin();
  const o = await getOverview();
  return (
    <div className="shell grid gap-x-10 gap-y-6 pt-6 md:pt-8 lg:grid-cols-[12rem_minmax(0,1fr)]">
      <AdminNav waiting={{ suppliers: o.pendingSuppliers, reports: o.openReports }} />
      {/* Company names can be one very long word. */}
      <div className="min-w-0 max-lg:wrap-anywhere">{children}</div>
    </div>
  );
}
