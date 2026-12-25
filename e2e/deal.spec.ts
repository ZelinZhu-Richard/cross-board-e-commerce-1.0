import { expect, test } from '@playwright/test';
import type { MessagePage } from '@zelo/shared';
import { join, listTote, log, PNG, say } from './people.js';

const REAL_AI = process.env.E2E_REAL_AI === 'true';

/** The promise of the whole site: two people, two languages, one deal, nothing lost or doubled. */
test('an English buyer and a Chinese supplier agree a deal in one chat', async ({ browser }) => {
  const [buyer, supplier] = await Promise.all([
    join(browser, { type: 'BUYER', locale: 'en', name: 'Dana Reyes', company: 'Harbor Row Shop' }),
    join(browser, { type: 'SUPPLIER', locale: 'zh', name: '周敏', company: '晨帆箱包厂' }),
  ]);
  const product = await listTote(supplier);
  // It starts where it does for a real buyer: on the product.
  await buyer.page.goto(`/en/product/${product.slug}`);
  await buyer.page.getByRole('button', { name: 'Ask the supplier' }).filter({ visible: true }).first().click();
  await buyer.page.waitForURL(/\/en\/messages\/\w+/);
  const c = { id: new URL(buyer.page.url()).pathname.split('/').pop()! };
  await supplier.page.goto(`/zh/messages/${c.id}`);
  await Promise.all([log(buyer).waitFor(), log(supplier).waitFor()]);

  await test.step('each side reads the other in its own language, with the same figures', async () => {
    await buyer.page.getByRole('textbox', { name: 'Message', exact: true }).pressSequentially('Hi', { delay: 30 });
    await expect(supplier.page.getByRole('status').filter({ hasText: 'Dana Reyes 正在输入' })).toBeAttached();
    await say(buyer, 'Hi, we need 1,500 canvas totes with a one-colour logo at $4.20 each, delivered by April 20. Is that possible?');
    const arrived = log(supplier).locator('.fig').filter({ hasText: /4\.20?/ });
    await expect(arrived.first()).toBeVisible();
    if (REAL_AI) await expect(log(supplier)).toContainText(/帆布.*1[,，]?500|1[,，]?500.*帆布/s);
    await expect(log(buyer).getByText('Read', { exact: true })).toBeVisible();
    await say(supplier, '可以做。1500个单价4.60美元，交期25天，定金30%，发货前付70%。');
    await expect(log(buyer).locator('.fig').filter({ hasText: '4.60' }).first()).toBeVisible();
    if (REAL_AI) await expect(log(buyer)).toContainText(/25[ -]days?.*30%.*70%|30%.*70%.*25[ -]days?/s);
    await expect(log(buyer).getByText('do not match')).toHaveCount(0);
  });

  await test.step('messages written while offline arrive once, in order', async () => {
    await buyer.context.setOffline(true);
    await say(buyer, 'Offline note one: 40 cm straps please.');
    await say(buyer, 'Offline note two: 12 oz canvas.');
    await buyer.context.setOffline(false);
    await expect(log(supplier).getByText(/12\s?(oz|盎司|安)/i).first()).toBeVisible({ timeout: 45_000 });
    const { items } = await supplier.call<MessagePage>('get', `/conversations/${c.id}/messages?limit=50`);
    expect(items.filter((m) => m.text?.startsWith('Offline note')).map((m) => m.text)).toEqual(['Offline note one: 40 cm straps please.', 'Offline note two: 12 oz canvas.']);
    expect(items.map((m) => m.seq), 'no gap in the numbering').toEqual(items.map((_, i) => i + 1));
    expect(new Set(items.map((m) => m.clientId)).size, 'nothing saved twice').toBe(items.length);
    // The stand-in for AI repeats the original, so only the real one can show that the note was translated.
    if (REAL_AI) await expect(log(supplier).getByText('Offline note two')).toHaveCount(0);
  });

  await test.step('the details sheet is shared', async () => {
    const p = supplier.page;
    await p.getByRole('tab', { name: '要求' }).click();
    await p.getByRole('button', { name: '填写要求' }).click();
    await p.getByLabel('数量', { exact: true }).fill('1500');
    await p.getByLabel('面料材质').fill('12安帆布，本白');
    await p.getByRole('button', { name: '保存并同步给对方' }).click();
    await expect(log(buyer).getByText('Order details').first()).toBeVisible();
  });

  await test.step('both approve one design', async () => {
    const p = buyer.page;
    await p.getByRole('tab', { name: 'Designs' }).click();
    await p.getByRole('button', { name: 'New design' }).click();
    const form = p.getByRole('dialog');
    await form.getByLabel('Name', { exact: true }).fill('Harbor logo tote');
    await form.locator('input[type=file]').first().setInputFiles({ name: 'logo.png', mimeType: 'image/png', buffer: PNG });
    await form.getByRole('button', { name: 'Share design' }).click();
    // The product described above may have been drawn by itself as well, so the buttons are looked for in this design.
    const design = (x: typeof p) => x.getByRole('tabpanel').locator('section').filter({ has: x.getByRole('heading', { name: 'Harbor logo tote' }) });
    await design(p).getByRole('button', { name: 'Approve this version' }).click();
    await supplier.page.getByRole('tab', { name: '设计' }).click();
    await design(supplier.page).getByRole('button', { name: '确认此版本' }).click();
    await expect(p.getByText('Both approved').first()).toBeVisible();
  });

  await test.step('quote, counteroffer, acceptance, order', async () => {
    const s = supplier.page;
    await s.getByRole('tab', { name: '报价' }).click();
    await s.getByRole('button', { name: '填写报价' }).first().click();
    const form = s.getByRole('dialog');
    await expect(form.getByText('填完所有价格后显示')).toBeVisible();
    await form.getByLabel('品名及说明').fill('帆布托特包，单色丝印');
    await form.getByLabel('数量', { exact: true }).fill('1500');
    await form.getByLabel('单价', { exact: true }).fill('4.60');
    await expect(form.getByText(/6,900\.00/)).toBeVisible();
    await form.getByLabel('生产周期（天）').fill('25');
    await form.getByLabel('起算时间').selectOption({ label: '样品确认' });
    // The design both approved goes with the order because the offer names it.
    await expect(form.getByRole('checkbox', { name: 'Harbor logo tote，第 1 版' })).toBeChecked();
    await form.getByLabel('备注').fill('含单色丝印');
    await form.getByRole('button', { name: '发送报价' }).click();

    const b = buyer.page;
    await b.getByRole('tab', { name: /Quotes/ }).click();
    await expect(b.getByRole('tabpanel').getByText('$6,900.00').first()).toBeVisible();
    await expect(b.getByRole('tabpanel')).toContainText('25 days from sample approval');
    await expect(b.getByRole('tabpanel')).toContainText('Harbor logo tote, version 1');
    // What was written in Chinese has a translation beside it.
    await expect(b.getByRole('tabpanel').getByText('Original in Chinese').first()).toBeVisible();
    await b.getByRole('button', { name: 'Counter', exact: true }).click();
    await b.getByRole('dialog').getByLabel('Price each').fill('4.40');
    await b.getByRole('dialog').getByRole('button', { name: 'Send counteroffer' }).click();

    await expect(s.getByRole('tabpanel').getByText(/6,600\.00/).first()).toBeVisible();
    await expect(s.getByRole('tabpanel').getByText(/原为/).first()).toBeVisible();
    await s.getByRole('button', { name: '接受', exact: true }).click();
    const sure = s.getByRole('dialog');
    // The question shows the same marks as the offer: the new price, and the note that is gone.
    for (const text of ['6,600.00', /原为\s*1,500 × US\$4\.60/, '本次报价已不含以下备注', '含单色丝印', '自样品确认起 25 天', 'Harbor logo tote']) await expect(sure).toContainText(text);
    await sure.getByRole('button', { name: /接受/ }).click();
    await expect(s.getByRole('link', { name: '查看订单' }).first()).toBeVisible();
    // One order, the same number and total on both sides.
    const [ours, theirs] = [log(buyer).getByRole('article').filter({ hasText: 'Awaiting payment' }), log(supplier).getByRole('article').filter({ hasText: '待付款' })];
    await expect(ours).toHaveCount(1);
    await expect(ours).toContainText('$6,600.00');
    await expect(theirs).toHaveCount(1);
    await expect(theirs).toContainText('6,600.00');
    expect((await ours.innerText()).match(/O-\w{8}/)?.[0]).toBe((await theirs.innerText()).match(/O-\w{8}/)?.[0]);
  });

  await test.step('simulated deposit, sample, production, shipping and delivery, seen live by both', async () => {
    const [b, s] = [buyer.page, supplier.page];
    await Promise.all([b.getByRole('link', { name: 'Open order' }).first().click(), s.getByRole('link', { name: '查看订单' }).first().click()]);
    const next = (p: typeof b) => p.locator('section').filter({ has: p.locator('#next-move') });
    // Presses the next step's button, then the one in its dialog.
    const act = async (p: typeof b, open: string | RegExp, confirm: string | RegExp, fill?: (d: ReturnType<typeof b.getByRole>) => Promise<void>) => {
      await next(p).getByRole('button', { name: open, exact: typeof open === 'string' }).click();
      const d = p.getByRole('dialog');
      await fill?.(d);
      await d.getByRole('button', { name: confirm, exact: typeof confirm === 'string' }).click();
      await expect(d).toHaveCount(0);
    };
    await expect(next(s)).toContainText('等待Harbor Row Shop支付首笔款项');
    await expect(s.getByText('生产周期为样品确认后 25 天。')).toBeVisible();
    await expect(b.getByRole('heading', { name: 'Delivery terms and note' })).toBeVisible();
    await expect(b.getByText('Harbor logo tote, version 1').first()).toBeVisible();
    await act(b, /^Pay \$1,980\.00 \(simulated\)$/, /simulated/);
    await expect(b.getByText('Paid (simulated)').first()).toBeVisible();
    await expect(b.getByText('No money moves.').first()).toBeVisible();
    await act(b, 'Approve design', 'Approve design');
    await act(s, '开始打样', '开始打样');
    await act(b, 'Approve sample', 'Approve sample');
    await expect(b.getByText(/25 days after the sample was approved/)).toBeVisible();
    await act(s, '开始生产', '开始生产');
    await expect(b.getByRole('button', { name: 'Cancel order' })).toHaveCount(0);
    await act(s, '开始质检', '开始质检');
    await act(s, '开始包装', '开始包装');
    await act(b, /^Pay \$4,620\.00 \(simulated\)$/, /simulated/);
    await act(b, 'Add address', 'Use this address', async (d) => {
      for (const [label, value] of [['Recipient', 'Dana Reyes'], ['Phone', '+1 503 555 0142'], ['Street address', '18 Harbor Row'], ['City', 'Portland'], ['State or province', 'OR'], ['Postal code', '97209']]) await d.getByLabel(new RegExp(`^${label}`)).fill(value!);
      await d.getByLabel('Country or region').selectOption('US');
    });
    await act(s, '填写发货信息', '确认发货', async (d) => { await d.getByLabel('承运商').fill('DHL Express'); await d.getByLabel('运单号').fill('JD014600006281'); });
    await expect(b.getByText('JD014600006281').first()).toBeVisible();
    await act(b, 'Confirm delivery', 'Confirm delivery');
    await Promise.all([expect(next(b)).toContainText('Order complete'), expect(next(s)).toContainText('订单已完成')]);
  });

  await test.step('nobody else can look in', async () => {
    const stranger = await join(browser, { type: 'BUYER', locale: 'en', name: 'Sam Other', company: 'Other Shop' });
    const r = await stranger.context.request.get(`/api/conversations/${c.id}`);
    expect(r.status()).toBe(404);
    await stranger.page.goto(`/en/messages/${c.id}`);
    await expect(stranger.page.getByText('This conversation is not available')).toBeVisible();
    await stranger.context.close();
  });
  expect([...buyer.problems, ...supplier.problems]).toEqual([]);
});
