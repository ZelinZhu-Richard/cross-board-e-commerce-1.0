import { randomBytes } from 'node:crypto';
import { crc32, deflateSync } from 'node:zlib';
import { expect, type Browser, type BrowserContext, type Page } from '@playwright/test';
import type { CategoryNode, Locale, ManagedProduct, Me } from '@zelo/shared';

const ORIGIN = new URL(process.env.E2E_WEB ?? 'http://localhost:3000').origin;
export const id = () => randomBytes(8).toString('hex');
/** A real 64 by 64 navy PNG, built here so no picture file is needed. */
export const PNG = (() => {
  const size = 64;
  const chunk = (type: string, data: Buffer) => { const body = Buffer.concat([Buffer.from(type), data]); const out = Buffer.alloc(body.length + 8); out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4); return out; };
  const head = Buffer.alloc(13); head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.concat(Array.from({ length: size }, () => Buffer.from([22, 48, 92])))]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: size }, () => row)))), chunk('IEND', Buffer.alloc(0))]);
})();

export interface Person { me: Me; page: Page; context: BrowserContext; problems: string[]; call: <T>(method: 'get' | 'post' | 'put', path: string, data?: unknown) => Promise<T> }

/** A browser of their own, not signed in: `me` holds nothing but the language. */
export async function guest(browser: Browser, locale: Locale, mobile = false): Promise<Person> {
  const o = { locale, mobile };
  const context = await browser.newContext({ locale: o.locale === 'zh' ? 'zh-CN' : 'en-US', timezoneId: o.locale === 'zh' ? 'Asia/Shanghai' : 'America/Los_Angeles', ...(o.mobile ? { viewport: { width: 375, height: 760 }, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } }) });
  const page = await context.newPage();
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) problems.push(m.text()); });
  const call = async <T>(method: 'get' | 'post' | 'put', path: string, data?: unknown): Promise<T> => {
    const r = await context.request[method](`/api${path}`, { data, headers: { origin: ORIGIN } });
    expect(r.ok(), `${method} ${path}: ${r.status()} ${await r.text()}`).toBe(true);
    return (await r.json()) as T;
  };
  return { me: { locale } as Me, page, context, problems, call };
}

/** A new person with a company of their own, signed in, with a browser of their own. */
export async function join(browser: Browser, o: { type: 'BUYER' | 'SUPPLIER'; locale: Locale; name: string; company: string; mobile?: boolean }): Promise<Person> {
  const p = await guest(browser, o.locale, o.mobile);
  const me = await p.call<Me>('post', '/auth/register', { name: o.name, email: `e2e-${id()}@example.test`, password: id() + id(), locale: o.locale, accountType: o.type, companyName: o.company, country: o.locale === 'zh' ? 'CN' : 'US' });
  return { ...p, me };
}

/** Puts one tote bag on sale for a supplier. */
export async function listTote(p: Person): Promise<ManagedProduct> {
  const [bags] = (await p.call<CategoryNode[]>('get', '/categories')).filter((c) => c.slug === 'bags');
  const upload = await p.context.request.post('/api/files?purpose=PRODUCT', { multipart: { file: { name: 'tote.png', mimeType: 'image/png', buffer: PNG } }, headers: { origin: ORIGIN } });
  expect(upload.ok(), await upload.text()).toBe(true);
  const { url } = (await upload.json()) as { url: string };
  const product = await p.call<ManagedProduct>('post', '/manage/products', {
    categoryId: bags!.children[0]?.id ?? bags!.id, sku: `TOTE-${id()}`, title: { en: `Canvas tote ${id().slice(0, 5)}`, zh: '帆布托特包' }, description: { en: 'Heavy canvas tote for everyday use.', zh: '厚帆布托特包，日常通勤可用。' },
    currency: 'USD', retailPrice: 1200, samplePrice: 1000, moq: 100, priceTiers: [{ minQty: 100, unitPrice: 520 }, { minQty: 1000, unitPrice: 460 }], leadTimeMinDays: 15, leadTimeMaxDays: 30, readyToShip: true, customizable: true, weightGrams: 320, retailShipping: 500,
    specs: [], tags: ['tote'], images: [{ url, alt: { en: 'Canvas tote', zh: '帆布托特包' } }], variants: [{ sku: `T-${id()}`, options: { color: { en: 'Natural', zh: '本白', hex: '#E9E2D0' } }, priceDelta: 0, stock: 40 }],
  });
  return p.call('post', `/manage/products/${product.id}/status`, { status: 'PUBLISHED' });
}

export const log = (p: Person) => p.page.getByRole('log');
export async function say(p: Person, text: string) {
  await p.page.getByRole('textbox', { name: p.me.locale === 'zh' ? '消息' : 'Message', exact: true }).fill(text);
  await p.page.keyboard.press('Enter');
}
