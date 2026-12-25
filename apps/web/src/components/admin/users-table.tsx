'use client';
import { useTranslations } from 'next-intl';
import type { AdminUserRow } from '@zelo/shared';
import { api } from '@/lib/api';
import { Badge } from '@/components/ui/misc';
import { Time } from '@/components/ui/time';
import { ConfirmButton } from './confirm-button';
import { isDemoId } from './demo';
import { DemoBadge } from './status';
import { Cell, Row, Table } from './table';

export function UsersTable({ rows, myId }: { rows: AdminUserRow[]; myId: string }) {
  const t = useTranslations('admin.users');
  return (
    <Table actions label={t('title')} head={[t('person'), t('company'), t('state'), t('joined'), t('action')]}>
      {rows.map((u) => (
        <Row key={u.id}>
          <Cell className="max-lg:block lg:w-2/5">
            <p className="font-medium">{u.name}{isDemoId(u.id) && <span className="ml-2"><DemoBadge /></span>}</p>
            <p className="break-all text-steel">{u.email}</p>
          </Cell>
          <Cell label={t('company')}>{u.orgName ? <>{u.orgName}<span className="block text-steel">{u.orgType === 'BUYER' || u.orgType === 'SUPPLIER' ? t(`types.${u.orgType}`) : u.orgType}</span></> : <span className="text-steel">{t('noCompany')}</span>}</Cell>
          <Cell label={t('state')}><Badge tone={u.disabled ? 'alert' : 'ok'}>{t(u.disabled ? 'off' : 'on')}</Badge></Cell>
          <Cell label={t('joined')}><Time value={u.createdAt} className="whitespace-nowrap" /></Cell>
          <Cell className="max-lg:pt-3 lg:text-right">
            {u.id === myId ? <span className="inline-flex min-h-10 items-center text-steel">{t('you')}</span> : (
              <ConfirmButton label={t(u.disabled ? 'enable' : 'disable')} about={t(u.disabled ? 'enableNamed' : 'disableNamed', { name: u.name, email: u.email })} danger={!u.disabled} title={t(u.disabled ? 'enableTitle' : 'disableTitle', { name: u.name })} confirm={t(u.disabled ? 'enable' : 'disable')} done={t(u.disabled ? 'enabled' : 'disabled', { name: u.name })}
                run={() => api.post(`/admin/users/${u.id}/disable`, { disabled: !u.disabled })}>
                <p className="break-words"><span className="font-medium break-all">{u.email}</span>{u.orgName && <span className="block text-steel">{u.orgName}</span>}</p>
                <p>{t(u.disabled ? 'enableBody' : 'disableBody')}</p>
              </ConfirmButton>
            )}
          </Cell>
        </Row>
      ))}
    </Table>
  );
}
