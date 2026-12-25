import { expect, test, type Browser } from '@playwright/test';
import type { ConversationDetail, MessagePage } from '@zelo/shared';
import { id, join, log, PNG, say, type Person } from './people.js';

async function pair(browser: Browser, o: { mobileSupplier?: boolean; /** Both read English: nothing goes out for translation. */ english?: boolean } = {}) {
  const [buyer, supplier] = await Promise.all([
    join(browser, { type: 'BUYER', locale: 'en', name: 'Dana Reyes', company: 'Harbor Row Shop' }),
    join(browser, { type: 'SUPPLIER', locale: o.english ? 'en' : 'zh', name: '周敏', company: '晨帆箱包厂', mobile: o.mobileSupplier }),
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
  const { buyer, supplier, c } = await pair(browser, { english: true });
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
  await expect(log(buyer).getByText('Sends as soon as the file is ready.')).toBeVisible();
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
  // Several messages in one burst keep their order everywhere. Codes have no language, so they cost no translation.
  for (const n of [1, 2, 3, 4, 5]) await say(buyer, `P-${n}`);
  for (const page of [buyer.page, tab]) {
    await expect(page.getByRole('log').getByText(/^P-\d$/)).toHaveText(['P-1', 'P-2', 'P-3', 'P-4', 'P-5']);
    await expect(page.getByRole('log').locator('.fig', { hasText: '700' })).toHaveCount(1);
  }
  const saved = async () => (await buyer.call<MessagePage>('get', `/conversations/${c.id}/messages?limit=50`)).items;
  await expect.poll(async () => (await saved()).map((m) => m.text).filter((x) => x?.startsWith('P-'))).toEqual(['P-1', 'P-2', 'P-3', 'P-4', 'P-5']);
  const items = await saved();
  expect(items.map((m) => m.seq)).toEqual(items.map((_, i) => i + 1));
  await buyer.page.getByRole('searchbox', { name: 'Search people and messages' }).or(buyer.page.getByPlaceholder('Search people and messages')).first().fill('P-4');
  await expect(buyer.page.getByText('In messages')).toBeVisible();
  // What arrives while a search is open is found as well.
  await expect(buyer.page.locator('a[href*="?at="]')).toHaveCount(1);
  await buyer.call('post', `/conversations/${c.id}/messages`, { clientId: id(), text: 'P-4 again' });
  await expect(buyer.page.locator('a[href*="?at="]')).toHaveCount(2);
});

/*
 * Nothing a person typed may be lost, hidden, sent twice or put in the wrong order. Both people read English here,
 * so no message is sent out for translation. Where a test needs a translation, it is planted in the server's answer, and
 * a change of language stays in the browser: told of it, the server would have the whole thread translated.
 */
test.describe('on a bad connection', () => {
  test.describe.configure({ mode: 'serial' });
  let buyer: Person;
  let supplier: Person;
  let c: ConversationDetail;
  test.beforeAll(async ({ browser }) => {
    [buyer, supplier] = await Promise.all([
      join(browser, { type: 'BUYER', locale: 'en', name: 'Dana Reyes', company: 'Harbor Row Shop' }),
      join(browser, { type: 'SUPPLIER', locale: 'en', name: 'Min Zhou', company: 'Morning Sail Bags' }),
    ]);
    c = await buyer.call<ConversationDetail>('post', '/conversations', { supplierOrgId: supplier.me.org!.id, clientId: id() });
  });
  test.afterAll(async () => { await buyer.context.close(); await supplier.context.close(); });
  /** A fresh tab for every test, so that nothing blocked in one is still blocked in the next. */
  const tab = async (p: Person, locale = 'en') => { const page = await p.context.newPage(); await page.route('**/api/auth/me', (r) => (r.request().method() === 'PATCH' ? r.fulfill({ json: p.me }) : r.continue())); return { page, go: async () => { await page.goto(`/${locale}/messages/${c.id}`); await page.getByRole('log').waitFor(); }, box: page.getByRole('textbox', { name: locale === 'zh' ? '消息' : 'Message', exact: true }), log: page.getByRole('log') }; };
  const write = async (t: Awaited<ReturnType<typeof tab>>, text: string) => { await t.box.fill(text); await t.box.press('Enter'); };
  /**
   * Runs inside the page, so it holds until the tab is really gone. A Playwright route stops acting as soon as
   * `close()` is called, and a message tried again at that moment would reach the server after all.
   */
  const cannotSend = () => {
    const real = window.fetch;
    window.fetch = (url, init) => (init?.method === 'POST' && String(url).endsWith('/messages') ? Promise.reject(new TypeError('Failed to fetch')) : real(url, init));
  };
  const texts = async () => (await supplier.call<MessagePage>('get', `/conversations/${c.id}/messages?limit=100`)).items.map((m) => m.text);
  const reply = (text: string) => supplier.call('post', `/conversations/${c.id}/messages`, { clientId: id(), text });

  test('what is typed and what arrives while the thread is loading all stays', async () => {
    const t = await tab(buyer);
    let release = () => {};
    const held = new Promise<void>((r) => { release = r; });
    await t.page.route('**/messages?limit=50', async (route) => { const answer = await route.fetch(); await held; await route.fulfill({ response: answer }); });
    await t.go();
    for (const n of [1, 2, 3]) await write(t, `Early ${n}`);
    await expect.poll(async () => (await texts()).filter((x) => x?.startsWith('Early'))).toEqual(['Early 1', 'Early 2', 'Early 3']);
    await reply('Early answer');
    release();
    await expect(t.log.getByText(/^Early/)).toHaveText(['Early 1', 'Early 2', 'Early 3', 'Early answer']);
    await expect(t.box).toHaveValue('');
    await t.page.close();
  });

  test('messages written offline survive closing the tab and go out once, in order', async () => {
    const [one, two] = [await tab(buyer), await tab(buyer)];
    for (const t of [one, two]) { await t.page.addInitScript(cannotSend); await t.go(); }
    await write(one, 'Offline 1');
    await write(one, 'Offline 2');
    await expect(one.log.getByText('Waiting for a connection. It goes out by itself.').first()).toBeVisible();
    await expect(two.log.getByText(/^Offline/), 'the other tab shows them too').toHaveText(['Offline 1', 'Offline 2']);
    await write(two, 'Offline 3');
    await one.page.close();
    await two.page.close();
    expect((await texts()).filter((x) => x?.startsWith('Offline'))).toEqual([]);
    // Back on any page of the site, in two tabs at once.
    const [back, home] = [await tab(buyer), await buyer.context.newPage()];
    await Promise.all([back.go(), home.goto('/en')]);
    await expect(back.log.getByText(/^Offline/)).toHaveText(['Offline 1', 'Offline 2', 'Offline 3']);
    await expect(back.log.getByText('Waiting for a connection. It goes out by itself.')).toHaveCount(0);
    await expect.poll(async () => (await texts()).filter((x) => x?.startsWith('Offline'))).toEqual(['Offline 1', 'Offline 2', 'Offline 3']);
    await expect.poll(() => back.page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('outbox:')))).toEqual([]);
    await home.close();
    await back.page.close();
  });

  test('a translation that finishes while the connection is down is there when it returns', async () => {
    const t = await tab(buyer, 'zh');
    let done = false;
    await t.page.route(/\/api\/.*\/messages\?/, async (route) => {
      const answer = await route.fetch();
      const page = (await answer.json()) as MessagePage;
      for (const m of page.items) if (m.text === 'We can make 700 pieces.') m.translations = { zh: { locale: 'zh', status: done ? 'DONE' : 'PENDING', text: done ? '我们可以做700个。' : null, machineText: null, correctedBy: null, correctedByOrgId: null, figures: [], issues: null } };
      await route.fulfill({ response: answer, json: page });
    });
    let down = false;
    let cut = () => {};
    await t.page.routeWebSocket(/socket\.io/, (ws) => {
      if (down) { void ws.close({ code: 1001 }); return; }
      const server = ws.connectToServer();
      cut = () => { void ws.close({ code: 1001 }); void server.close({ code: 1001 }); };
    });
    await reply('We can make 700 pieces.');
    await t.go();
    await expect(t.log.getByText('翻译中')).toBeVisible();
    down = true; cut();
    await expect(t.page.getByText('连接已断开', { exact: false })).toBeVisible();
    // No socket at all: the page asks by itself.
    done = true;
    await expect(t.log.getByText('我们可以做700个。')).toBeVisible();
    // And after a real reconnect, without asking in between.
    done = false;
    down = false;
    await t.page.reload();
    await expect(t.log.getByText('翻译中')).toBeVisible();
    await expect(t.page.getByText('连接已断开', { exact: false })).toHaveCount(0);
    done = true; cut();
    await expect(t.log.getByText('我们可以做700个。')).toBeVisible();
    await t.page.close();
  });

  test('changing the language, or leaving while a file uploads, keeps the message', async () => {
    const t = await tab(buyer);
    let online = false;
    await t.page.route('**/messages', (route) => (route.request().method() === 'POST' && !online ? route.abort('internetdisconnected') : route.continue()));
    let release = () => {};
    const held = new Promise<void>((r) => { release = r; });
    await t.page.route('**/files', async (route) => { await held; await route.continue(); });
    await t.go();
    await write(t, 'Switch 1');
    await t.page.getByRole('button', { name: /language and currency/i }).click();
    // The thread is opened again, not taken from before: that is what has old messages translated for the new reader.
    const opened = t.page.waitForRequest(/\/messages\?limit=50/);
    await t.page.getByRole('menuitemradio', { name: '中文' }).click();
    await opened;
    await expect(t.page).toHaveURL(/\/zh\//);
    await expect(t.log.getByText('Switch 1')).toBeVisible();
    online = true;
    await t.page.locator('input[type=file]').first().setInputFiles({ name: 'front.png', mimeType: 'image/png', buffer: PNG });
    const zh = t.page.getByRole('textbox', { name: '消息', exact: true });
    await zh.fill('Switch 2');
    await zh.press('Enter');
    await expect(t.log.getByText('文件上传完成后自动发送。')).toBeVisible();
    await t.page.getByRole('banner').locator('a[href="/zh"]').first().click();
    await expect(t.page).not.toHaveURL(new RegExp(c.id));
    release();
    await expect.poll(async () => (await texts()).filter((x) => x?.startsWith('Switch'))).toEqual(['Switch 1', 'Switch 2']);
    await t.page.close();
  });

  test('a message that was not on screen yet does not count as read', async () => {
    const t = await tab(buyer);
    let deaf = false;
    let cut = () => {};
    await t.page.routeWebSocket(/socket\.io/, (ws) => { if (deaf) { void ws.close({ code: 1001 }); return; } const server = ws.connectToServer(); cut = () => { void ws.close({ code: 1001 }); void server.close({ code: 1001 }); }; });
    await t.page.route(/\/api\/.*\/messages\?/, (route) => (deaf ? route.abort() : route.continue()));
    await t.go();
    await expect(t.log.getByText('Switch 2')).toBeVisible();
    deaf = true; cut();
    await reply('The minimum is now 3,000.');
    await write(t, 'We take 500.');
    await expect.poll(async () => (await texts()).at(-1)).toBe('We take 500.');
    const read = async () => { const [d, m] = await Promise.all([supplier.call<ConversationDetail>('get', `/conversations/${c.id}`), supplier.call<MessagePage>('get', `/conversations/${c.id}/messages?limit=100`)]); return d.participants.find((p) => p.userId === buyer.me.id)!.lastReadSeq - m.items.find((x) => x.text === 'The minimum is now 3,000.')!.seq; };
    expect(await read(), 'the mark stays before it').toBeLessThan(0);
    deaf = false;
    await t.page.bringToFront();
    await expect(t.log.getByText('The minimum is now 3,000.')).toBeVisible();
    await expect.poll(read).toBeGreaterThanOrEqual(0);
    await t.page.close();
  });

  test('what was said while the person was on another page is there on the way back', async () => {
    const t = await tab(buyer);
    await t.page.goto('/en/messages');
    await expect(t.page.getByRole('link', { name: /Morning Sail Bags/ })).toBeVisible();
    await t.page.getByRole('banner').locator('a[href="/en"]').first().click();
    await expect(t.page).toHaveURL(/\/en$/);
    await reply('Said while you were away.');
    await t.page.getByRole('banner').getByRole('link', { name: /Messages/ }).first().click();
    await expect(t.page.getByRole('link', { name: /Said while you were away/ })).toBeVisible({ timeout: 8000 });
    await t.page.close();
  });

  test('a suggestion goes below what was being written', async () => {
    const t = await tab(buyer);
    await t.page.route('**/assist', (route) => route.fulfill({ json: { task: 'QUESTIONS', questions: ['What is the lead time?'] } }));
    await t.go();
    await t.box.fill('We need 500 bags by March.');
    await t.page.getByRole('tab', { name: 'Assistant' }).click();
    await t.page.getByRole('button', { name: 'What should I ask?' }).click();
    await t.page.getByRole('button', { name: 'What is the lead time?' }).click();
    await expect(t.box).toHaveValue('We need 500 bags by March.\nWhat is the lead time?');
    await t.page.reload();
    await expect(t.box, 'both are kept as the draft').toHaveValue('We need 500 bags by March.\nWhat is the lead time?');
    await t.page.close();
  });

  test('signing out asks first, then leaves no unsent message on the device', async () => {
    const t = await tab(buyer);
    await t.page.route('**/messages', (route) => (route.request().method() === 'POST' ? route.abort('internetdisconnected') : route.continue()));
    await t.go();
    await write(t, 'Never mind');
    await expect(t.log.getByText('Waiting for a connection. It goes out by itself.')).toBeVisible();
    const signOut = async () => { await t.page.getByRole('button', { name: 'Account' }).click(); await t.page.getByRole('menuitem', { name: 'Sign out' }).click(); };
    t.page.once('dialog', (d) => { expect(d.message()).toContain('not been sent'); void d.dismiss(); });
    await signOut();
    await expect(t.log.getByText('Never mind')).toBeVisible();
    // The server does not hear it: the person is still signed in, and must know that before leaving the computer.
    await t.page.route('**/auth/logout', (route) => route.abort('internetdisconnected'));
    t.page.once('dialog', (d) => void d.accept());
    await signOut();
    await expect(t.page.getByText('No connection. Check your network')).toBeVisible();
    await expect(t.log.getByText('Never mind')).toBeVisible();
    await t.page.unroute('**/auth/logout');
    t.page.once('dialog', (d) => void d.accept());
    await signOut();
    await expect(t.page.getByRole('link', { name: 'Sign in' }).first()).toBeVisible();
    expect(await t.page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter((k) => /^(outbox|draft)/.test(k)))).toEqual([]);
    expect((await texts()).filter((x) => x === 'Never mind')).toEqual([]);
    await t.page.close();
  });
});
