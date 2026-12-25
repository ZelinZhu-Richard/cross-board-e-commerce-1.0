import { expect, test, type Browser } from '@playwright/test';
import type { ConversationDetail, MessagePage } from '@zelo/shared';
import { id, join, log, PNG, say, type Person } from './people.js';

async function pair(browser: Browser, o: { mobileSupplier?: boolean } = {}) {
  const [buyer, supplier] = await Promise.all([
    join(browser, { type: 'BUYER', locale: 'en', name: 'Dana Reyes', company: 'Harbor Row Shop' }),
    join(browser, { type: 'SUPPLIER', locale: 'zh', name: '周敏', company: '晨帆箱包厂', mobile: o.mobileSupplier }),
  ]);
  const c = await buyer.call<ConversationDetail>('post', '/conversations', { supplierOrgId: supplier.me.org!.id, clientId: id() });
  return { buyer, supplier, c };
}
const openAt = async (p: Person, c: ConversationDetail) => { await p.page.goto(`/${p.me.locale}/messages/${c.id}`); await log(p).waitFor(); };

test('works on a phone, from the list to the deal and back', async ({ browser }) => {
  const { buyer, supplier, c } = await pair(browser, { mobileSupplier: true });
  await openAt(buyer, c);
  await say(buyer, 'Could you make 300 caps in navy?');
  const p = supplier.page;
  await p.goto('/zh/messages');
  await p.getByRole('link', { name: /Harbor Row Shop/ }).click();
  await expect(log(supplier).locator('.fig', { hasText: '300' }).first()).toBeVisible();
  const box = p.getByRole('textbox', { name: '消息', exact: true });
  expect((await box.boundingBox())!.height, 'an empty box is one line high').toBeLessThan(60);
  await box.fill('可以，300顶没问题。');
  await p.getByRole('button', { name: '发送', exact: true }).click();
  await expect(log(buyer).locator('.fig', { hasText: '300' }).nth(1)).toBeVisible();
  await p.getByRole('button', { name: '交易详情' }).click();
  await expect(p.getByRole('dialog').getByRole('tab', { name: '报价' })).toBeVisible();
  await p.keyboard.press('Escape');
  await expect(p.getByRole('dialog')).toHaveCount(0);
  expect(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), 'no sideways scrolling').toBe(true);
  await p.getByRole('link', { name: '全部会话' }).click();
  await expect(p).toHaveURL(/\/zh\/messages$/);
});

test('attachments reach the other side and nobody else', async ({ browser }) => {
  const { buyer, supplier, c } = await pair(browser);
  await Promise.all([openAt(buyer, c), openAt(supplier, c)]);
  await buyer.page.locator('input[type=file]').first().setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: PNG });
  await expect(buyer.page.getByRole('button', { name: 'Remove logo.png' })).toBeVisible();
  await say(buyer, 'Our logo');
  await expect(log(supplier).getByText('Our logo', { exact: false }).first()).toBeVisible();
  // Enter while the file is still on its way: the message waits for it and then goes by itself, once.
  let release = () => {};
  const held = new Promise<void>((r) => { release = r; });
  await buyer.page.route('**/files', async (route) => { await held; await route.continue(); });
  await buyer.page.locator('input[type=file]').first().setInputFiles({ name: 'back.png', mimeType: 'image/png', buffer: PNG });
  await say(buyer, 'And the back');
  await expect(buyer.page.getByText('Sends as soon as the file is ready.')).toBeVisible();
  release();
  await expect(log(supplier).getByRole('img', { name: /back/ })).toHaveCount(1);
  await expect(buyer.page.getByRole('textbox', { name: 'Message', exact: true })).toHaveValue('');
  const picture = log(supplier).getByRole('img', { name: /logo/ }).first();
  await expect(picture).toBeVisible();
  const url = (await picture.getAttribute('src'))!;
  expect((await supplier.context.request.get(url)).status()).toBe(200);
  const stranger = await join(browser, { type: 'BUYER', locale: 'en', name: 'Sam Other', company: 'Other Shop' });
  const visitor = await browser.newContext();
  expect((await stranger.context.request.get(url)).status()).toBe(404);
  expect([401, 404]).toContain((await visitor.request.get(url)).status());
});

test('a person can correct a translation, and both see who did', async ({ browser }) => {
  const { buyer, supplier, c } = await pair(browser);
  await Promise.all([openAt(buyer, c), openAt(supplier, c)]);
  await say(supplier, '这款包用12安帆布，每个2.95美元。');
  const p = supplier.page;
  await expect(log(supplier).getByRole('button', { name: '查看译文' }).first()).toBeVisible();
  await log(supplier).getByRole('button', { name: '查看译文' }).first().click();
  await log(supplier).getByRole('button', { name: '修改译文' }).first().click();
  await p.getByRole('log').getByRole('textbox').fill('This bag is 12 oz canvas, $2.95 each.');
  await p.getByRole('button', { name: '保存修改' }).click();
  await expect(log(buyer)).toContainText('This bag is 12 oz canvas, $2.95 each.');
  await expect(log(buyer)).toContainText('Corrected by 周敏');
});

test('two tabs stay the same, and an unfinished Chinese word is never sent', async ({ browser }) => {
  const { buyer, supplier, c } = await pair(browser);
  await Promise.all([openAt(buyer, c), openAt(supplier, c)]);
  const tab = await buyer.context.newPage();
  await tab.goto(`/en/messages/${c.id}`);
  await tab.getByRole('log').waitFor();
  const box = supplier.page.getByRole('textbox', { name: '消息', exact: true });
  await box.fill('你hao');
  await box.dispatchEvent('compositionstart');
  await box.dispatchEvent('keydown', { key: 'Enter', isComposing: true, keyCode: 229 });
  await expect(box).toHaveValue('你hao');
  await box.dispatchEvent('compositionend');
  await say(supplier, '你好，700个可以。');
  // Several messages in one burst keep their order everywhere.
  for (const n of [1, 2, 3, 4, 5]) await say(buyer, `Point ${n}`);
  for (const page of [buyer.page, tab]) {
    await expect(page.getByRole('log').getByText(/^Point \d$/)).toHaveText(['Point 1', 'Point 2', 'Point 3', 'Point 4', 'Point 5']);
    await expect(page.getByRole('log').locator('.fig', { hasText: '700' })).toHaveCount(1);
  }
  const { items } = await buyer.call<MessagePage>('get', `/conversations/${c.id}/messages?limit=50`);
  expect(items.map((m) => m.seq)).toEqual(items.map((_, i) => i + 1));
  await buyer.page.getByRole('searchbox', { name: 'Search people and messages' }).or(buyer.page.getByPlaceholder('Search people and messages')).first().fill('Point 4');
  await expect(buyer.page.getByText('In messages')).toBeVisible();
});
