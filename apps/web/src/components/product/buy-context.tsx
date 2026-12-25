'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import type { CartLine, CartView, Currency, ProductDetail, VariantView } from '@zelo/shared';
import { usePathname, useRouter } from '@/i18n/routing';
import { ApiFailure, api, toQuery } from '@/lib/api';
import { toCount } from '@/lib/parse';
import { useMe, usePreferences, type ShopMode } from '@/components/shell/preferences';
import { useErrorText, useToast } from '@/components/ui/feedback';
import { bulkFrom, firstVariant, MAX_QUANTITY, MAX_SAMPLES, offerFor, stockFor, type Offer } from './buying';
import { useReturnFocus } from './use-return-focus';
import { useWords } from './use-words';

export interface Added { line: CartLine; currency: Currency }
interface Buy {
  product: ProductDetail;
  mode: ShopMode;
  setMode: (m: ShopMode) => void;
  variant: VariantView | undefined;
  setVariant: (v: VariantView) => void;
  /** What is typed, which may not be a number yet. */
  text: string;
  setText: (t: string) => void;
  quantity: number | null;
  error: string | null;
  offer: Offer;
  stock: ReturnType<typeof stockFor>;
  words: ReturnType<typeof useWords>;
  /** Who is looking decides what they can do here. */
  viewer: 'BUYER' | 'VISITOR' | 'SUPPLIER' | 'OWNER' | 'NO_COMPANY';
  busy: 'cart' | 'sample' | null;
  add: (sample?: boolean) => Promise<void>;
  added: Added | null;
  closeAdded: () => void;
  /** The panel's own buttons: while they are on screen the phone bar stays away. */
  actions: RefObject<HTMLDivElement | null>;
}
const Ctx = createContext<Buy | null>(null);
export const useBuy = () => {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useBuy needs BuyProvider');
  return ctx;
};

export function BuyProvider({ product: p, start, children }: { product: ProductDetail; start: { variantId?: string; quantity?: number }; children: ReactNode }) {
  const t = useTranslations('product.buy');
  const me = useMe();
  const { mode, setMode } = usePreferences();
  const router = useRouter();
  const pathname = usePathname();
  const client = useQueryClient();
  const toast = useToast();
  const errorText = useErrorText();
  const words = useWords(p.supplierCard.capacityUnit, p.currency);
  const [variantId, setVariantId] = useState(() => (p.variants.find((v) => v.id === start.variantId) ?? firstVariant(p))?.id);
  // One or two for yourself and hundreds for a shop are different numbers, so each way of buying keeps its own.
  const [texts, setTexts] = useState({ retail: String(start.quantity && mode === 'retail' ? start.quantity : 1), bulk: String(start.quantity && mode !== 'retail' ? start.quantity : Math.max(1, bulkFrom(p))) });
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<Buy['busy']>(null);
  const [added, setAdded] = useState<Added | null>(null);
  const rememberFocus = useReturnFocus(!!added);
  const actions = useRef<HTMLDivElement>(null);
  const kind = mode === 'retail' ? 'retail' : 'bulk';
  const text = texts[kind];
  // The page can be refreshed underneath with new variants, so the choice is looked up every time.
  const variant = p.variants.find((v) => v.id === variantId) ?? firstVariant(p);
  const parsed = toCount(text);
  const quantity = parsed !== null && parsed >= 1 && parsed <= MAX_QUANTITY ? parsed : null;
  const error = quantity === null ? (parsed !== null && parsed > MAX_QUANTITY ? t('tooMany', { amount: words.amount(MAX_QUANTITY) }) : t('badQuantity')) : problem;
  const viewer: Buy['viewer'] = !me ? 'VISITOR' : me.org?.id === p.supplier.id ? 'OWNER' : me.org?.type === 'SUPPLIER' ? 'SUPPLIER' : me.org ? 'BUYER' : 'NO_COMPANY';
  useEffect(() => setProblem(null), [mode]);

  const add = useCallback(async (sample = false) => {
    if (!variant || (!sample && quantity === null)) return;
    if (!me) {
      router.push(`/login?next=${encodeURIComponent(`${pathname}${toQuery({ variant: variant.id, quantity: sample ? null : quantity })}`)}`);
      return;
    }
    rememberFocus();
    setBusy(sample ? 'sample' : 'cart');
    setProblem(null);
    try {
      const cart = await api.post<CartView>('/cart', { variantId: variant.id, quantity: sample ? 1 : quantity, isSample: sample });
      for (const g of cart.groups) for (const line of g.lines) if (line.variant.id === variant.id && line.isSample === sample) setAdded({ line, currency: g.currency });
      void client.invalidateQueries({ queryKey: ['me'] });
      void client.invalidateQueries({ queryKey: ['cart'] });
    } catch (e) {
      const atLimit = e instanceof ApiFailure && e.code === 'VALIDATION' && e.fields?.quantity;
      if (sample) toast.fail(atLimit ? t('sampleLimit', { count: MAX_SAMPLES }) : e);
      else if (atLimit) setProblem(t('tooMany', { amount: words.amount(MAX_QUANTITY) }));
      else { setProblem(errorText(e)); toast.fail(e); }
    } finally { setBusy(null); }
  }, [variant, quantity, me, router, pathname, client, toast, errorText, t, words, rememberFocus]);

  const value = useMemo<Buy>(() => ({
    product: p, mode, setMode, variant, text, quantity, error, words, viewer, busy, add, added, actions,
    setVariant: (v) => { setVariantId(v.id); setProblem(null); },
    setText: (next) => { setTexts((s) => ({ ...s, [kind]: next })); setProblem(null); },
    offer: offerFor(p, variant?.priceDelta ?? 0, quantity ?? 1),
    stock: stockFor(p, variant?.stock ?? 0, quantity ?? 1),
    closeAdded: () => setAdded(null),
  }), [p, mode, setMode, variant, text, quantity, error, words, viewer, busy, add, added, kind]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
