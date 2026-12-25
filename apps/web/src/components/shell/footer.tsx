import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/routing';
import { BRAND } from '@/lib/brand';

const COLUMNS = {
  buy: [['/market', 'market'], ['/suppliers', 'suppliers'], ['/rfqs/new', 'rfq'], ['/orders', 'orders']],
  sell: [['/register?as=supplier', 'openShop'], ['/plans', 'plans'], ['/help#suppliers', 'supplierHelp']],
  company: [['/about', 'about'], ['/help', 'help'], ['/protection', 'protection']],
  legal: [['/legal/terms', 'terms'], ['/legal/privacy', 'privacy'], ['/legal/marketplace', 'policies']],
} as const;

export async function Footer() {
  const t = await getTranslations('common.footer');
  return (
    <footer className="mt-24 bg-navy-deep text-white">
      <div className="shell grid gap-10 py-14 md:grid-cols-[1.4fr_repeat(4,1fr)]">
        <div>
          <p className="text-2xl font-bold tracking-tight [font-stretch:125%]">{BRAND}</p>
          <p className="mt-3 max-w-xs text-sm text-navy-tint">{t('line')}</p>
        </div>
        {Object.entries(COLUMNS).map(([key, links]) => (
          <nav key={key} aria-label={t(`columns.${key}`)}>
            <p className="text-sm font-semibold">{t(`columns.${key}`)}</p>
            <ul className="mt-3 space-y-1">
              {links.map(([href, label]) => <li key={href}><Link href={href} className="inline-block py-1 text-sm text-navy-tint underline-offset-4 hover:text-white hover:underline">{t(`links.${label}`)}</Link></li>)}
            </ul>
          </nav>
        ))}
      </div>
      <div className="border-t border-navy"><p className="shell py-5 text-xs text-navy-tint">{t('simulated')}</p></div>
    </footer>
  );
}
