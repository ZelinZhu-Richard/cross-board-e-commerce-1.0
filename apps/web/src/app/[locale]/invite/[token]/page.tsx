import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { InvitePreview } from '@zelo/shared';
import { ApiFailure } from '@/lib/api';
import { BRAND } from '@/lib/brand';
import { getMe, serverGet } from '@/lib/server-api';
import { AuthFrame } from '@/components/account/auth-frame';
import { RegisterForm } from '@/components/account/register-form';
import { InviteChoice } from '@/components/account/invite-choice';
import { EmptyState } from '@/components/ui/feedback';

type Props = { params: Promise<{ locale: string; token: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: (await getTranslations({ locale: (await params).locale, namespace: 'account.invite' }))('title'), robots: { index: false } };
}

/** Null when the link is used, expired, withdrawn or mistyped. The API gives one answer for all of them. */
async function previewOf(token: string): Promise<InvitePreview | null> {
  if (!/^[\w-]{20,200}$/.test(token)) return null;
  try { return await serverGet<InvitePreview>(`/team/invites/${token}`); } catch (e) {
    if (e instanceof ApiFailure && (e.status === 410 || e.status === 404)) return null;
    throw e;
  }
}

export default async function InvitePage({ params }: Props) {
  const { locale, token } = await params;
  setRequestLocale(locale);
  const [t, me, invite] = await Promise.all([getTranslations('account'), getMe(), previewOf(token)]);
  if (!invite) return <div className="shell py-16 md:py-20"><h1 className="sr-only">{t('invite.title')}</h1><EmptyState title={t('invite.invalidTitle')} body={t('invite.invalidBody')} /></div>;
  const role = t(`roles.${invite.orgType}.${invite.role}`);
  if (me) return <InviteChoice me={me} invite={invite} role={role} />;
  return (
    <AuthFrame category="bags">
      <h1 className="text-2xl">{t('invite.heading', { company: invite.orgName })}</h1>
      <p className="mt-2 text-steel">{t('invite.body', { brand: BRAND })}</p>
      <dl className="mt-6 border-y py-3 text-sm">
        <div className="flex justify-between gap-4 py-1"><dt className="text-steel">{t('invite.kind')}</dt><dd className="font-medium">{t(`invite.kinds.${invite.orgType}`)}</dd></div>
        <div className="flex justify-between gap-4 py-1"><dt className="text-steel">{t('invite.role')}</dt><dd className="font-medium">{role}</dd></div>
      </dl>
      <p className="mt-3 text-sm text-steel">{t(`roleHelp.${invite.orgType}.${invite.role}`)}</p>
      <RegisterForm next={null} inviteToken={token} />
      <p className="mt-4 text-sm text-steel">{t('invite.newOnly', { brand: BRAND })}</p>
    </AuthFrame>
  );
}
