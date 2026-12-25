'use client';
import { useRef, useState, type FormEvent } from 'react';
import { Star } from 'lucide-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { pickText, type Address, type Locale, type OrderDetail } from '@zelo/shared';
import { api, ApiFailure } from '@/lib/api';
import { cn } from '@/lib/cn';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/feedback';
import { Field, Textarea } from '@/components/ui/field';
import { Dialog } from '@/components/ui/overlay';
import { AddressFields, focusFirstProblem, readAddress, serverProblems, toDraft, type AddressProblems } from '../buying/address-form';
import { thumb } from '../buying/options';
import { orderKey } from './use-order';
import { useOrderAction } from './use-order-action';

export function CancelDialog({ order, onClose }: { order: OrderDetail; onClose: () => void }) {
  const t = useTranslations('buying.order');
  const { busy, run } = useOrderAction(order.id);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const box = e.currentTarget.elements.namedItem('reason') as HTMLTextAreaElement;
    const reason = box.value.trim();
    if (reason.length < 3) { setError(t('reasonShort')); box.focus(); return; }
    setError(null);
    const failed = await run('cancel', { reason }, t('cancelDone'));
    if (failed instanceof ApiFailure && failed.fields) setError(t('reasonShort'));
    // The words stay for another try, unless the order can no longer be canceled at all.
    else if (!failed || (failed instanceof ApiFailure && [403, 404, 409].includes(failed.status))) onClose();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={t('cancelTitle')} description={order.mySide === 'BUYER' ? t('cancelBuyer') : t('cancelSupplier')} footer={<><Button variant="quiet" onClick={onClose}>{t('keep')}</Button><Button variant="danger" type="submit" form="cancel-form" busy={busy}>{t('cancel')}</Button></>}>
      <form id="cancel-form" noValidate onSubmit={(e) => void submit(e)}><Field label={t('reason')} error={error}><Textarea name="reason" maxLength={500} required /></Field></form>
    </Dialog>
  );
}

export function AddressDialog({ order, onClose }: { order: OrderDetail; onClose: () => void }) {
  const t = useTranslations('buying.order');
  const c = useTranslations('common');
  const { busy, run } = useOrderAction(order.id);
  const [draft, setDraft] = useState(() => toDraft(order.shippingAddress));
  const [touched, setTouched] = useState(false);
  // An order without an address starts from the one the buyer keeps, unless they are already typing.
  const saved = useQuery({ queryKey: ['addresses'], queryFn: ({ signal }) => api.get<Address[]>('/addresses', signal), enabled: !order.shippingAddress });
  const start = saved.data?.find((x) => x.isDefault) ?? saved.data?.[0];
  if (start && !touched && !order.shippingAddress) { setTouched(true); setDraft(toDraft(start)); }
  const [problems, setProblems] = useState<AddressProblems>({});
  const form = useRef<HTMLFormElement>(null);
  const show = (p: AddressProblems) => { setProblems(p); focusFirstProblem(form.current); };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const r = readAddress(draft);
    if (!r.address) { show(r.problems); return; }
    const failed = await run('address', { address: r.address }, t('addressSaved'));
    if (!failed) onClose(); else { const p = serverProblems(failed, draft); if (p) show(p); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={t('addressTitle')} footer={<><Button variant="quiet" onClick={onClose}>{c('cancel')}</Button><Button type="submit" form="address-form" busy={busy}>{t('saveAddress')}</Button></>}>
      <form id="address-form" ref={form} noValidate onSubmit={(e) => void submit(e)}><AddressFields value={draft} problems={problems} onChange={(d) => { setTouched(true); setDraft(d); }} /></form>
    </Dialog>
  );
}

export function ReviewDialog({ order, item, onClose }: { order: OrderDetail; item: OrderDetail['items'][number]; onClose: () => void }) {
  const t = useTranslations('buying.review');
  const c = useTranslations('common');
  const locale = useLocale() as Locale;
  const client = useQueryClient();
  const toast = useToast();
  const [rating, setRating] = useState(0);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ rating?: string; body?: string }>({});
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const body = String(new FormData(form).get('body') ?? '').trim();
    const missing = { rating: rating ? undefined : t('needRating'), body: body.length < 3 ? t('needBody') : undefined };
    setErrors(missing);
    if (missing.rating || missing.body) { form.querySelector<HTMLElement>(missing.rating ? '[name="rating"]' : '[name="body"]')?.focus(); return; }
    setBusy(true);
    try { await api.post(`/products/${item.productId}/reviews`, { orderId: order.id, rating, body }); toast.ok(t('sent')); onClose(); }
    catch (err) { if (err instanceof ApiFailure && err.code === 'CONFLICT') { toast.fail(t('already')); onClose(); } else toast.fail(err); }
    finally { setBusy(false); void client.invalidateQueries({ queryKey: orderKey(order.id) }); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={t('title')} description={t('public')} footer={<><Button variant="quiet" onClick={onClose}>{c('cancel')}</Button><Button type="submit" form="review-form" busy={busy}>{t('send')}</Button></>}>
      <form id="review-form" noValidate onSubmit={(e) => void submit(e)} className="flex flex-col gap-5">
        <p className="flex items-center gap-3 text-sm font-medium">{item.imageUrl && <img src={thumb(item.imageUrl)} alt="" className="size-14 rounded-md object-cover" />}{pickText(item.title, locale)}</p>
        <fieldset aria-describedby={errors.rating ? 'rating-error' : undefined}>
          <legend className="mb-1 text-sm font-medium">{t('rating')}</legend>
          <div className="-ml-2 flex items-center">
            {[1, 2, 3, 4, 5].map((n) => (
              <label key={n} className="grid size-11 cursor-pointer place-items-center rounded-md hover:bg-navy-tint has-focus-visible:outline-2 has-focus-visible:outline-navy">
                <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => { setRating(n); setErrors((x) => ({ ...x, rating: undefined })); }} className="sr-only" />
                <Star className={cn('size-7 text-navy', n <= rating && 'fill-navy')} aria-hidden /><span className="sr-only">{t('stars', { count: n })}</span>
              </label>
            ))}
            {rating > 0 && <span className="ml-2 text-sm">{t(`words.${rating as 5}`)}</span>}
          </div>
          {errors.rating && <p id="rating-error" role="alert" className="text-xs font-medium text-alert">{errors.rating}</p>}
        </fieldset>
        <Field label={t('body')} error={errors.body}><Textarea name="body" maxLength={2000} placeholder={t('example')} /></Field>
      </form>
    </Dialog>
  );
}
