import { getTranslations } from 'next-intl/server';

/** The names are the real ones: apps/api auth and preferences, and next-intl for the language. */
const ROWS = { session: 'zelo_session', locale: 'NEXT_LOCALE', currency: 'zelo_currency', mode: 'zelo_mode', tab: null, outbox: null, both: null } as const;

export async function CookieTable() {
  const t = await getTranslations('info.legal.privacy.s.cookies');
  return (
    <table aria-labelledby="cookies" className="mt-5 w-full max-w-3xl border-t text-sm max-sm:block">
      <thead className="max-sm:sr-only"><tr className="border-b text-left text-steel">{(['name', 'purpose', 'lasts'] as const).map((k) => <th key={k} scope="col" className="py-2 pr-6 font-medium">{t(k)}</th>)}</tr></thead>
      <tbody className="max-sm:block">
        {(Object.keys(ROWS) as (keyof typeof ROWS)[]).map((k) => (
          <tr key={k} className="border-b align-top max-sm:block max-sm:py-3">
            <th scope="row" className="py-2.5 pr-6 text-left font-medium max-sm:block max-sm:p-0">{ROWS[k] ?? t(`rows.${k as 'tab' | 'outbox' | 'both'}.name`)}</th>
            <td className="py-2.5 pr-6 max-sm:block max-sm:p-0">{t(`rows.${k}.purpose`)}</td>
            <td className="py-2.5 text-steel max-sm:block max-sm:p-0">{t(`rows.${k}.lasts`)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
