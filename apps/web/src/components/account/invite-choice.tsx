'use client';
import { useState } from 'react';
import { useTranslations } from 'next-intl';
import type { InvitePreview, Me } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { api } from '@/lib/api';
import { forgetDrafts } from '@/lib/drafts';
import { forgetChat, hasUnsent } from '@/components/chat/chat-session';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/feedback';
import { homeFor } from './next-path';

/** Someone signed in opened an invite. The link makes new accounts only, so say that instead of failing later. */
export function InviteChoice({ me, invite, role }: { me: Me; invite: InvitePreview; role: string }) {
  const t = useTranslations('account.invite');
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const chat = useTranslations('chat');
  const leave = async () => {
    if (hasUnsent() && !window.confirm(chat('signOutUnsent'))) return;
    setBusy(true);
    try { await api.post('/auth/logout'); forgetChat(); forgetDrafts(); window.location.reload(); } catch (e) { toast.fail(e); setBusy(false); }
  };
  return (
    <div className="shell py-12 md:py-20">
      <h1 className="text-2xl">{t('signedInTitle', { name: me.name })}</h1>
      <p className="mt-4 max-w-prose">{t('signedInBody', { company: invite.orgName, role })}</p>
      {me.org?.name === invite.orgName && <p className="mt-3 max-w-prose font-medium">{t('signedInSame')}</p>}
      <p className="mt-3 max-w-prose text-steel">{t('signedInNext')}</p>
      <div className="mt-8 flex flex-wrap gap-2">
        <Button asChild><Link href={homeFor(me)}>{t('stay')}</Link></Button>
        <Button variant="secondary" busy={busy} onClick={() => void leave()}>{t('signOut')}</Button>
      </div>
    </div>
  );
}
