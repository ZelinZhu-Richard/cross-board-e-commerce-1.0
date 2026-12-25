import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Page } from '@playwright/test';
import type { ConversationDetail } from '@zelo/shared';
import { id, join, listTote, log, type Person } from './people.js';

test.describe.configure({ mode: 'parallel' });

const SIZES = [{ width: 1440, height: 900 }, { width: 375, height: 760 }];
const RULES = ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'];

/** Opens every address at both sizes and lists what is wrong, so one run shows all the faults. */
async function inspect(p: Person, paths: string[], name: string) {
  const wrong: string[] = [];
  await p.page.emulateMedia({ reducedMotion: 'reduce' });
  for (const size of SIZES) {
    await p.page.setViewportSize(size);
    for (const path of paths) {
      const at = `${name} ${p.me.locale} ${size.width} ${path || '/'}`;
      const response = await p.page.goto(`/${p.me.locale}${path}`);
      await p.page.locator('h1:visible').first().waitFor({ timeout: 10_000 }).catch(() => wrong.push(`${at}: no visible main heading`));
      if (response!.status() !== 200) wrong.push(`${at}: status ${response!.status()}`);
      if (path.startsWith('/messages/')) await log(p).waitFor();
      const found = await p.page.evaluate(() => ({ wide: document.documentElement.scrollWidth > document.documentElement.clientWidth, headings: document.querySelectorAll('h1').length, lang: document.documentElement.lang, text: document.body.innerText }));
      if (found.wide) wrong.push(`${at}: scrolls sideways`);
      if (found.headings !== 1) wrong.push(`${at}: ${found.headings} main headings`);
      if (!found.lang.startsWith(p.me.locale)) wrong.push(`${at}: language is ${found.lang}`);
      const raw = /\b(?:common|home|market|product|chat|deals|requests|buying|selling|account|admin|info)\.[a-zA-Z]+(?:\.[a-zA-Z]+)*\b|undefined|\bNaN\b|\[object|Invalid Date/.exec(found.text);
      if (raw) wrong.push(`${at}: shows "${raw[0]}"`);
      const { violations } = await new AxeBuilder({ page: p.page }).withTags(RULES).analyze();
      for (const v of violations) wrong.push(`${at}: ${v.id} on ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(', ')}`);
    }
  }
  return [...wrong, ...p.problems];
}

async function pair(browser: Browser, buyerLocale: 'en' | 'zh') {
  const [buyer, supplier] = await Promise.all([
    join(browser, { type: 'BUYER', locale: buyerLocale, name: 'Dana Reyes', company: 'Harbor Row Shop' }),
    join(browser, { type: 'SUPPLIER', locale: buyerLocale === 'en' ? 'zh' : 'en', name: '周敏', company: '晨帆箱包厂' }),
  ]);
  const product = await listTote(supplier);
  const c = await buyer.call<ConversationDetail>('post', '/conversations', { supplierOrgId: supplier.me.org!.id, productId: product.id, clientId: id(), text: 'Could you make 300 of these in navy?' });
  return { buyer, supplier, product, c };
}

for (const locale of ['en', 'zh'] as const) {
  test(`every page is accessible and fits, with a buyer reading ${locale}`, async ({ browser }) => {
    const { buyer, supplier, product, c } = await pair(browser, locale);
    const shop = `/suppliers/${supplier.me.org!.slug}`;
    const wrong = await Promise.all([
      inspect(buyer, ['', '/market', '/market?q=tote', '/suppliers', shop, `/product/${product.slug}`, '/compare', '/plans', '/help', '/about', '/protection', '/legal/privacy'], 'buyer'),
      inspect(supplier, ['/dashboard', '/selling/products', '/selling/products/new', `/selling/products/${product.id}`, '/selling/storefront', '/orders', '/messages', `/messages/${c.id}`, '/designs', '/notifications', '/settings'], 'supplier'),
      (async () => {
        const mine: Person = { ...buyer, page: await buyer.context.newPage(), problems: [] };
        return inspect(mine, ['/dashboard', '/cart', '/orders', '/saved', '/rfqs', '/rfqs/new', '/designs', '/messages', `/messages/${c.id}`, '/settings'], 'buyer account');
      })(),
    ]);
    expect(wrong.flat()).toEqual([]);
  });
}

/** Presses Tab until something with this name has the focus. */
async function tabTo(page: Page, name: RegExp, limit = 60) {
  for (let n = 0; n < limit; n++) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate(() => { const e = document.activeElement as HTMLElement; return e.getAttribute('aria-label') ?? ((e as HTMLInputElement).labels?.[0]?.textContent || e.innerText || ''); });
    if (name.test(at)) return;
  }
  throw new Error(`Tab never reached ${name}`);
}

test('a deal can be started with the keyboard alone', async ({ browser }) => {
  const { buyer, product } = await pair(browser, 'en');
  const { page } = buyer;
  // The development server now and then reloads a page's code under the first key press.
  await expect(async () => {
    await page.goto(`/en/product/${product.slug}`);
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused({ timeout: 500 });
  }).toPass();
  await page.keyboard.press('Enter');
  await tabTo(page, /^Ask the supplier/);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/en\/messages\//);
  await log(buyer).waitFor();
  await tabTo(page, /^Message$/, 120);
  await page.keyboard.type('Can you print our logo on 500 pcs?');
  await page.keyboard.press('Enter');
  await expect(log(buyer).getByText('Can you print our logo on')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Message', exact: true }), 'ready for the next message').toBeFocused();
});
