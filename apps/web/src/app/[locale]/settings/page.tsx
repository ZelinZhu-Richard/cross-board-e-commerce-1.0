import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Address, ManagedStorefront, PendingInvite, TeamMember } from '@zelo/shared';
import { redirect } from '@/i18n/routing';
import { getMe, serverGet } from '@/lib/server-api';
import { AddressBook } from '@/components/account/address-book';
import { CompanySettings } from '@/components/account/company-settings';
import { PasswordSettings } from '@/components/account/password-settings';
import { ProfileSettings } from '@/components/account/profile-settings';
import { TeamSettings } from '@/components/account/team-settings';

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await getTranslations({ locale: (await params).locale, namespace: 'account.settings' }))('title') };
}

export default async function SettingsPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const me = await getMe();
  if (!me) return redirect({ href: '/login?next=/settings', locale });
  const { org } = me;
  const [t, addresses, team, invites, storefront] = await Promise.all([
    getTranslations('account.settings'),
    serverGet<Address[]>('/addresses'),
    org ? serverGet<TeamMember[]>('/team') : [],
    org && org.role !== 'AGENT' ? serverGet<PendingInvite[]>('/team/invites') : [],
    org?.type === 'SUPPLIER' ? serverGet<ManagedStorefront>('/manage/storefront') : null,
  ]);
  // Suppliers cannot order, so an empty address book would only puzzle them.
  const showAddresses = org?.type === 'BUYER' || addresses.length > 0;
  const sections = ['profile', ...(org ? ['company', 'team'] : []), ...(showAddresses ? ['addresses'] : []), 'password'] as const;
  return (
    <div className="shell grid gap-x-16 py-10 md:py-14 lg:grid-cols-[12rem_minmax(0,46rem)]">
      <h1 className="mb-8 text-2xl lg:col-span-2">{t('title')}</h1>
      <nav aria-label={t('sections')} className="hidden lg:block">
        <ul className="sticky top-36 -ml-3">{sections.map((s) => <li key={s}><a href={`#${s}`} className="flex min-h-10 items-center rounded-sm px-3 text-sm font-medium hover:bg-mist">{t(`${s}.title`)}</a></li>)}</ul>
      </nav>
      <div className="min-w-0">
        {me.isDemo && <p className="mb-8 rounded-md bg-navy-tint px-4 py-3 text-sm">{t('demo')}</p>}
        {!org && <p className="mb-8 rounded-md bg-navy-tint px-4 py-3 text-sm">{t('noCompany')}</p>}
        <div className="divide-y *:py-10 [&>:first-child]:pt-0">
          <ProfileSettings me={me} />
          {org && <CompanySettings me={me} org={org} storefront={storefront} />}
          {org && <TeamSettings me={me} org={org} team={team} invites={invites} />}
          {showAddresses && <AddressBook initial={addresses} shared={me.isDemo} />}
          <PasswordSettings me={me} />
        </div>
      </div>
    </div>
  );
}
