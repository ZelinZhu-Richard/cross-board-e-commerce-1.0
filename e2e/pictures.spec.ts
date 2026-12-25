import { expect, test } from '@playwright/test';
import type { ConversationDetail } from '@zelo/shared';
import { id, join, log, say } from './people.js';

/**
 * Nobody presses a button here: describing the product is enough. The words in AI-DRAW(...) are for the stand-in
 * used in CI. The real AI reads the sentence around them.
 */
test('a product described in the chat is drawn by itself, and again when the description changes', async ({ browser }) => {
  test.setTimeout(360_000);
  const [buyer, supplier] = await Promise.all([
    join(browser, { type: 'BUYER', locale: 'en', name: 'Dana Reyes', company: 'Harbor Row Shop' }),
    join(browser, { type: 'SUPPLIER', locale: 'zh', name: '周敏', company: '晨帆箱包厂' }),
  ]);
  const c = await buyer.call<ConversationDetail>('post', '/conversations', { supplierOrgId: supplier.me.org!.id, clientId: id() });
  await Promise.all([buyer.page.goto(`/en/messages/${c.id}`), supplier.page.goto(`/zh/messages/${c.id}`)]);
  await Promise.all([log(buyer).waitFor(), log(supplier).waitFor()]);
  const cards = (p: typeof buyer, words: string) => log(p).getByRole('article').filter({ hasText: words });
  const [en, zh] = [cards(buyer, 'drawn from this chat'), cards(supplier, 'AI 根据本会话生成的概念图')];

  await say(buyer, 'We want a navy canvas baseball cap with a white anchor on the front. AI-DRAW(Anchor cap: Navy canvas cap with a white anchor)');
  await expect(en.locator('img')).toHaveCount(1, { timeout: 150_000 });
  await expect(zh.locator('img')).toHaveCount(1);
  await expect(en, 'nobody sent it').toContainText('Automatic picture');

  await say(buyer, 'Please make the whole cap red instead of navy. AI-DRAW(Anchor cap: Red canvas cap)');
  await expect(en.locator('img')).toHaveCount(2, { timeout: 150_000 });
  await expect(en.last()).toContainText('Version 2');
  await expect(zh.locator('img')).toHaveCount(2);

  await en.last().getByRole('button', { name: 'Open design' }).last().click();
  const panel = buyer.page.getByRole('tabpanel');
  await expect(panel.getByText('AI draws the product as you describe it')).toBeVisible();
  await expect(panel.getByText('Drawn from the chat')).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Approve this version' })).toBeVisible();
  const { designs } = await buyer.call<ConversationDetail>('get', `/conversations/${c.id}`);
  expect(designs.map((d) => d.versions.length), 'one design with two versions').toEqual([2]);
  if (process.env.E2E_SHOTS) for (const [n, p] of [['en', buyer], ['zh', supplier]] as const) await p.page.screenshot({ path: `${process.env.E2E_SHOTS}/${n}.png` });
  expect([...buyer.problems, ...supplier.problems]).toEqual([]);
});
