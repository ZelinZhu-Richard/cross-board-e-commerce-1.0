import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/routing';
import { BRAND } from '@/lib/brand';
import { getMe } from '@/lib/server-api';

type Links = readonly (readonly [href: string, label: string])[];
const HELP: Links = [['/plans', 'plans'], ['/help#suppliers', 'supplierHelp']];
/** What someone can do here depends on who they are. */
const buying = (supplier: boolean): Links => [['/market', 'market'], ['/suppliers', 'suppliers'], ...(supplier ? [] : [['/rfqs/new', 'rfq'], ['/orders', 'orders']] as const)];
const selling = (signedIn: boolean, supplier: boolean): Links => [...(supplier ? [['/selling/products', 'products'], ['/selling/storefront', 'storefront']] as const : signedIn ? [] : [['/register?as=supplier', 'openShop']] as const), ...HELP];
const ALWAYS = {
  company: [['/about', 'about'], ['/help', 'help'], ['/protection', 'protection']],
  legal: [['/legal/terms', 'terms'], ['/legal/privacy', 'privacy'], ['/legal/marketplace', 'policies']],
} as const;

export async function Footer() {
  const [t, me] = await Promise.all([getTranslations('common.footer'), getMe()]);
  const supplier = me?.org?.type === 'SUPPLIER';
  const columns: Record<string, Links> = { buy: buying(supplier), sell: selling(!!me, supplier), ...ALWAYS };
  return (
    <footer className="mt-24 bg-navy-deep text-white">
      <div className="shell grid grid-cols-2 gap-x-6 gap-y-9 py-12 md:grid-cols-[1.4fr_repeat(4,1fr)] md:py-14">
        <div className="max-md:col-span-2">
          <p className="text-2xl font-bold tracking-tight [font-stretch:125%]">{BRAND}</p>
          <p className="mt-3 max-w-xs text-sm text-navy-tint">{t('line')}</p>
        </div>
        {Object.entries(columns).map(([key, links]) => (
          <nav key={key} aria-label={t(`columns.${key}`)}>
            <p className="text-sm font-semibold">{t(`columns.${key}`)}</p>
            <ul className="mt-2">
              {links.map(([href, label]) => <li key={href}><Link href={href} className="inline-flex min-h-10 items-center text-sm text-navy-tint md:min-h-8 underline-offset-4 hover:text-white hover:underline">{t(`links.${label}`)}</Link></li>)}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-navy"><p className="shell py-5 text-xs text-navy-tint">{t('simulated')}</p></div>
    </footer>
  );
}
