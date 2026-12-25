'use client';
import { useState, type FormEvent } from 'react';
import { useFormatter, useTranslations } from 'next-intl';
import { type ConversationDetail, type Currency, type SendMessageInput } from '@zelo/shared';
import { Link } from '@/i18n/routing';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Badge, OrgMark, T, Verified } from '@/components/ui/misc';
import { Thumb } from '../selling/thumb';
import { Money } from '@/components/ui/money';
import { Dialog } from '@/components/ui/overlay';
import { useToast } from '@/components/ui/feedback';

/** Who is in the conversation, what it is about, and what came of it. */
export function OverviewPanel({ conversation: c, onSend }: { conversation: ConversationDetail; onSend: (m: Omit<SendMessageInput, 'clientId'>) => Promise<void> }) {
  const t = useTranslations('deals.overview');
  const common = useTranslations('common');
  const format = useFormatter();
  const toast = useToast();
  const [sample, setSample] = useState(false);
  const p = c.product;
  const other = c.mySide === 'BUYER' ? c.supplier : c.buyer;
  const askSample = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setSample(false);
    onSend({ sampleRequest: { productId: p!.id, quantity: Number(data.get('quantity')), note: String(data.get('note') ?? '').trim() || undefined } }).catch(toast.fail);
  };
  return (
    <div className="flex flex-col gap-7 text-sm">
      <section className="flex gap-3">
        <OrgMark name={other.name} />
        <div className="min-w-0"><p className="font-semibold"><T text={other.names} fallback={other.name} /></p><p className="flex flex-wrap items-center gap-x-3 text-steel">{common.has(`countries.${other.country}`) ? common(`countries.${other.country}`) : other.country}{c.mySide === 'BUYER' && c.supplier.verified && <Verified />}</p>{c.mySide === 'BUYER' && <Link href={`/suppliers/${c.supplier.slug}`} className="mt-1 inline-flex min-h-8 items-center text-navy underline-offset-2 hover:underline">{t('visit')}</Link>}{c.isDemo && <p><Badge>{common('demo')}</Badge></p>}</div>
      </section>
      {p && (
        <section>
          <h3 className="mb-3 text-base">{t('product')}</h3>
          <Link href={`/product/${p.slug}`} className="flex gap-3 hover:underline">{p.image && <Thumb image={p.image} px={300} className="size-20 rounded-md" />}<span className="font-medium"><T text={p.title} /></span></Link>
          <table className="data mt-4 w-full"><thead className="text-left text-steel"><tr><th className="pb-1 font-normal">{t('from')}</th><th className="pb-1 text-right font-normal">{t('each')}</th></tr></thead><tbody>{p.priceTiers.map((x) => <tr key={x.minQty} className="border-t"><td className="py-1.5">{format.number(x.minQty)}</td><td className="py-1.5 text-right"><Money amount={x.unitPrice} currency={p.currency as Currency} /></td></tr>)}</tbody></table>
          {c.mySide === 'BUYER' && <Button size="sm" variant="secondary" className="mt-4" onClick={() => setSample(true)}>{t('askSample')}</Button>}
        </section>
      )}
      {c.orders.length > 0 && <section><h3 className="mb-2 text-base">{t('orders')}</h3><ul className="divide-y border-y">{c.orders.map((o) => <li key={o.id}><Link href={`/orders/${o.id}`} className="flex min-h-11 items-center justify-between gap-3 hover:underline"><span className="data font-medium">{o.number}</span><Money amount={o.total} currency={o.currency as Currency} /></Link></li>)}</ul></section>}
      <section><h3 className="mb-2 text-base">{t('people')}</h3><ul className="flex flex-col gap-2">{c.participants.map((x) => <li key={x.userId} className="flex items-center gap-2"><span className={x.online ? 'size-2 rounded-full bg-ok' : 'size-2 rounded-full bg-line-strong'} aria-hidden /><span className="font-medium">{x.name}</span><span className="text-steel">{common(`languageNames.${x.locale}`)}{x.online ? `, ${t('online')}` : ''}</span></li>)}</ul></section>
      {p && <Dialog open={sample} onOpenChange={setSample} title={t('askSample')} description={t('sampleBody')}><form onSubmit={askSample} className="flex flex-col gap-4"><Field label={t('sampleQuantity')} hint={p.samplePrice !== null ? <>{t('samplePrice')} <Money amount={p.samplePrice} currency={p.currency as Currency} /></> : undefined}><Input name="quantity" type="number" min={1} max={100} defaultValue={1} required className="w-32" /></Field><Field label={t('sampleNote')} optional={common('optional')}><Textarea name="note" maxLength={1000} rows={3} /></Field><Button type="submit" className="self-start">{t('sendSample')}</Button></form></Dialog>}
    </div>
  );
}
