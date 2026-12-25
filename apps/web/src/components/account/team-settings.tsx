'use client';
import { useRef, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import type { InviteCreated, InviteInput, Me, PendingInvite, TeamMember } from '@zelo/shared';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Button, IconButton } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { useToast } from '@/components/ui/feedback';
import { Time } from '@/components/ui/time';
import { Dialog } from './dialog';
import { Section } from './section';

type Org = NonNullable<Me['org']>;
const TEAM = ['team'];
const INVITES = ['team', 'invites'];

export function TeamSettings({ me, org, team, invites }: { me: Me; org: Org; team: TeamMember[]; invites: PendingInvite[] }) {
  const t = useTranslations('account.settings.team');
  const roleName = useTranslations(`account.roles.${org.type}`);
  const roleHelp = useTranslations(`account.roleHelp.${org.type}`);
  const c = useTranslations('common');
  const toast = useToast();
  const client = useQueryClient();
  const { data: members } = useQuery({ queryKey: TEAM, queryFn: ({ signal }) => api.get<TeamMember[]>('/team', signal), initialData: team });
  const [removing, setRemoving] = useState<TeamMember | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const owner = org.role === 'OWNER' && !me.isDemo;
  const refresh = () => client.invalidateQueries({ queryKey: TEAM });
  const act = async (m: TeamMember, work: () => Promise<unknown>, done: string) => {
    setBusy(m.membershipId);
    try { await work(); await refresh(); toast.ok(done); setRemoving(null); } catch (e) { toast.fail(e); void refresh(); } finally { setBusy(null); }
  };
  return (
    <Section id="team" title={t('title')} body={t('body')}>
      <table className="w-full text-sm">
        <thead className="border-b text-left text-steel max-sm:sr-only"><tr><th scope="col" className="py-2 pr-4 font-normal">{t('person')}</th><th scope="col" className="py-2 pr-4 font-normal">{t('role')}</th><th scope="col" className="py-2 pr-4 font-normal">{t('joined')}</th>{owner && <th scope="col" className="w-11"><span className="sr-only">{c('remove')}</span></th>}</tr></thead>
        <tbody className="divide-y border-b max-sm:border-t">
          {members.map((m) => {
            const fixed = !owner || m.role === 'OWNER';
            return (
              <tr key={m.membershipId} className="max-sm:grid max-sm:grid-cols-[1fr_auto] max-sm:items-center max-sm:gap-x-3 max-sm:py-3 sm:h-16">
                <td className={cn('min-w-0 pr-4 max-sm:p-0', !(owner && !fixed) && 'max-sm:col-span-2')}><span className="font-medium break-words">{m.name}</span>{m.userId === me.id && <span className="text-steel"> ({t('you')})</span>}<span className="block break-all text-steel">{m.email}</span></td>
                <td className="pr-4 max-sm:order-3 max-sm:pt-1 max-sm:pr-0">{fixed ? roleName(m.role) : (
                  <Select aria-label={t('roleOf', { name: m.name })} value={m.role} aria-busy={busy === m.membershipId || undefined} className="h-10 min-w-36 text-sm" onChange={(e) => { if (busy) return; const role = e.target.value as InviteInput['role']; void act(m, () => api.patch(`/team/${m.membershipId}`, { role }), t('roleSaved', { name: m.name, role: roleName(role) })); }}>
                    {(['MANAGER', 'AGENT'] as const).map((r) => <option key={r} value={r}>{roleName(r)}</option>)}
                  </Select>
                )}</td>
                <td className="data pr-4 whitespace-nowrap text-steel max-sm:order-4 max-sm:pt-1 max-sm:pr-0 max-sm:text-right"><Time value={m.joinedAt} /></td>
                {owner && <td className={cn('text-right max-sm:order-2', fixed && 'max-sm:hidden')}>{!fixed && <IconButton label={t('removeOne', { name: m.name })} onClick={() => setRemoving(m)}><X className="size-4.5" aria-hidden /></IconButton>}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      <h3 className="mt-8 text-sm">{t('roles')}</h3>
      <dl className="mt-2 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
        {(['OWNER', 'MANAGER', 'AGENT'] as const).map((r) => <div key={r} className="sm:contents"><dt className="font-medium">{roleName(r)}</dt><dd className="text-steel">{roleHelp(r)}</dd></div>)}
      </dl>
      {me.isDemo ? <p className="mt-8 text-sm text-steel">{t('demoNote')}</p> : org.role === 'AGENT' ? <p className="mt-8 text-sm text-steel">{t('agentNote')}</p> : <Invites me={me} org={org} initial={invites} />}
      <Dialog
        open={!!removing} onOpenChange={(o) => !o && setRemoving(null)} title={t('removeTitle', { name: removing?.name ?? '' })}
        footer={<><Button variant="quiet" onClick={() => setRemoving(null)}>{c('cancel')}</Button><Button variant="danger" busy={!!removing && busy === removing.membershipId} onClick={() => { const m = removing!; void act(m, () => api.delete(`/team/${m.membershipId}`), t('removed', { name: m.name })); }}>{c('remove')}</Button></>}
      >
        <p>{t('removeBody')}</p>
      </Dialog>
    </Section>
  );
}

function Invites({ me, org, initial }: { me: Me; org: Org; initial: PendingInvite[] }) {
  const t = useTranslations('account.settings.team');
  const roleName = useTranslations(`account.roles.${org.type}`);
  const c = useTranslations('common');
  const toast = useToast();
  const client = useQueryClient();
  const { data: pending } = useQuery({ queryKey: INVITES, queryFn: ({ signal }) => api.get<PendingInvite[]>('/team/invites', signal), initialData: initial });
  const [made, setMade] = useState<{ url: string; expiresAt: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [role, setRole] = useState<InviteInput['role']>('AGENT');
  const [busy, setBusy] = useState(false);
  const [revoking, setRevoking] = useState<PendingInvite | null>(null);
  const box = useRef<HTMLInputElement>(null);
  const refresh = () => client.invalidateQueries({ queryKey: INVITES });
  // Only the owner may withdraw links other people made. The list gives names, not ids, so the name decides here and the server decides for real.

  const create = async () => {
    setBusy(true);
    try {
      const { token, expiresAt } = await api.post<InviteCreated>('/team/invites', { role });
      // No language in the address: whoever opens it gets their own.
      setMade({ url: `${window.location.origin}/invite/${token}`, expiresAt });
      setCopied(false);
      requestAnimationFrame(() => box.current?.focus());
      void refresh();
    } catch (e) { toast.fail(e); } finally { setBusy(false); }
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(made!.url); setCopied(true); toast.ok(c('copied')); } catch { box.current?.focus(); box.current?.select(); toast.fail(t('copyFailed')); }
  };
  const revoke = async (i: PendingInvite) => {
    setBusy(true);
    try { await api.delete(`/team/invites/${i.id}`); await refresh(); toast.ok(t('revoked')); setRevoking(null); setMade(null); } catch (e) { toast.fail(e); void refresh(); } finally { setBusy(false); }
  };
  return (
    <div className="mt-8 border-t pt-6">
      <h3 className="text-base">{t('inviteTitle')}</h3>
      <p className="mt-1 text-sm text-steel">{t('inviteBody')}</p>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <Field label={t('inviteRole')} className="w-56"><Select value={role} onChange={(e) => setRole(e.target.value as InviteInput['role'])}>{(org.role === 'OWNER' ? (['AGENT', 'MANAGER'] as const) : (['AGENT'] as const)).map((r) => <option key={r} value={r}>{roleName(r)}</option>)}</Select></Field>
        <Button variant="secondary" busy={busy && !revoking} onClick={() => void create()}>{t('create')}</Button>
      </div>
      {made && (
        <div className="mt-5 rounded-md bg-mist p-4">
          <div className="flex items-end gap-2">
            <Field label={t('link')} className="min-w-0 flex-1"><Input ref={box} readOnly value={made.url} onFocus={(e) => e.currentTarget.select()} className="data text-sm" /></Field>
            <Button icon={copied ? <Check className="size-4.5" aria-hidden /> : <Copy className="size-4.5" aria-hidden />} onClick={() => void copy()}>{c('copy')}</Button>
          </div>
          <p className="mt-2 text-xs text-steel">{t.rich('linkOnce', { time: () => <Time value={made.expiresAt} format="full" /> })}</p>
        </div>
      )}
      {pending.length > 0 && (
        <div className="mt-6">
          <h4 className="text-sm font-medium">{t('pending')}</h4>
          <ul className="mt-2 divide-y border-y text-sm">
            {pending.map((i) => (
              <li key={i.id} className="flex min-h-14 items-center justify-between gap-4 py-2">
                <span className="min-w-0"><span className="block break-words">{t('pendingRow', { role: roleName(i.role), name: i.createdBy })}</span><span className="data block text-xs text-steel">{t('validUntil')} <Time value={i.expiresAt} format="full" /></span></span>
                {i.mayRevoke && <Button size="sm" variant="quiet" className="h-10" aria-label={t('revokeOne', { role: roleName(i.role), name: i.createdBy })} onClick={() => setRevoking(i)}>{t('revoke')}</Button>}
              </li>
            ))}
          </ul>
        </div>
      )}
      <Dialog open={!!revoking} onOpenChange={(o) => !o && setRevoking(null)} title={t('revokeTitle')} footer={<><Button variant="quiet" onClick={() => setRevoking(null)}>{c('cancel')}</Button><Button variant="danger" busy={busy} onClick={() => void revoke(revoking!)}>{t('revoke')}</Button></>}><p>{t('revokeBody')}</p></Dialog>
    </div>
  );
}
