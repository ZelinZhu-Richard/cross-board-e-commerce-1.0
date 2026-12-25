'use client';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { Currency, Me, PublicConfig } from '@zelo/shared';
import { api } from '@/lib/api';
import { rememberCurrency, rememberMode } from '@/lib/preference-actions';

export type ShopMode = 'retail' | 'wholesale' | 'custom';
interface Preferences { me: Me | null; config: PublicConfig; currency: Currency; setCurrency: (c: Currency) => void; mode: ShopMode; setMode: (m: ShopMode) => void }
const Ctx = createContext<Preferences | null>(null);

/** Who is signed in, and how they like to see things. Filled on the server so the first paint is right. */
export function PreferencesProvider({ me, config, initialCurrency, initialMode, children }: { me: Me | null; config: PublicConfig; initialCurrency: Currency; initialMode: ShopMode; children: ReactNode }) {
  const [currency, setC] = useState(initialCurrency);
  const [mode, setM] = useState(initialMode);
  const setCurrency = useCallback((c: Currency) => {
    setC(c);
    void rememberCurrency(c);
    if (me) api.patch('/auth/me', { currency: c }).catch(() => undefined);
  }, [me]);
  const setMode = useCallback((m: ShopMode) => { setM(m); void rememberMode(m); }, []);
  const value = useMemo(() => ({ me, config, currency, setCurrency, mode, setMode }), [me, config, currency, setCurrency, mode, setMode]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export function usePreferences() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('usePreferences needs PreferencesProvider');
  return ctx;
}
export const useMe = () => usePreferences().me;
