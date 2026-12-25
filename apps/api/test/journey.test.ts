import sharp from 'sharp';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { STAGE_FLOW, type ConversationDetail, type DesignView, type MessagePage, type MessageView, type OrderDetail, type OrderStage, type QuoteInput, type QuoteView } from '@zelo/shared';
import { collect, startTestApp, until, type TestApp, type TestSocket, type TestUser } from './harness.js';

/** One deal from the first hello to the review, between an English buyer and a Chinese factory, watched live from both sides. */
let t: TestApp;
let buyer: TestUser;
let supplier: TestUser;
let outsider: TestUser;
beforeAll(async () => {
  t = await startTestApp();
  buyer = await t.user('BUYER', { locale: 'en', name: 'Maria Lopez' });
  supplier = await t.user('SUPPLIER', { locale: 'zh', name: '张伟' });
  outsider = await t.user('SUPPLIER', { name: 'Outsider' });
});
afterAll(() => t?.close());

/** What one person's open screen receives. Messages are kept by id, newest state wins, as the interface does. */
function watch(s: TestSocket) {
  const thread = new Map<string, MessageView>();
  s.on('message:upsert', (m) => { thread.set(m.id, { ...m, translations: { ...thread.get(m.id)?.translations, ...m.translations } }); });
  s.on('translation:update', (e) => { const m = thread.get(e.messageId); if (m) m.translations[e.translation.locale] = e.translation; });
  const list = () => [...thread.values()].sort((a, b) => a.seq - b.seq);
  return {
    list, notices: collect(s, 'notification'), changes: collect(s, 'conversation:changed'), reads: collect(s, 'conversation:read'),
    /** Waits for a message to be on screen in the given state. */
    see: (what: string, find: (m: MessageView) => unknown) => until(() => list().find(find)).catch(() => { throw new Error(`never saw ${what}: ${JSON.stringify(list().map((m) => [m.seq, m.kind, m.system?.event ?? m.text]))}`); }),
  };
}

it('takes a buyer and a factory from the first message to the review', async () => {
  const category = await t.prisma.category.create({ data: { slug: 'totes', names: { en: 'Totes', zh: '托特包' } } });
  const product = await t.prisma.product.create({
    data: {
      slug: 'harbor-tote', sku: 'HT-1', orgId: supplier.me.org!.id, categoryId: category.id, status: 'PUBLISHED', moq: 500, customizable: true,
      translations: { create: [{ locale: 'en', title: 'Harbor tote', description: '' }, { locale: 'zh', title: '港湾托特包', description: '' }] }, images: { create: [{ url: '/p/tote.webp' }] },
    },
  });
  const [b, s, x] = [watch(await buyer.socket()), watch(await supplier.socket()), watch(await outsider.socket())];
  const both = [b, s];
  const say = (u: TestUser, clientId: string, text: string) => u.post(`/conversations/${id}/messages`, { clientId, text }).expect(201);
  const system = (event: string, key?: string) => (m: MessageView) => m.system?.event === event && (!key || Object.values(m.system.params).includes(key));

  // --- talking
  const first = 'Hello, we need 1,500 totes by March 15';
  const opened = await buyer.post('/conversations', { productId: product.id, text: first, clientId: 'journey-0001' });
  expect(opened.status, JSON.stringify(opened.body)).toBe(201);
  const { id } = opened.body as ConversationDetail;
  const hello = await s.see('the first message in Chinese', (m) => m.text === first && m.translations.zh?.status === 'DONE');
  expect(hello.translations.zh!.text).toBe(`[translated] ${first}`);
  expect(hello.figures.map((f) => f.key)).toEqual(['number:1500', 'date:03-15']);
  await supplier.post(`/conversations/${id}/read`, { seq: hello.seq }).expect(201);
  await until(() => b.reads.some((r) => r.userId === supplier.me.id && r.seq >= hello.seq));
  await say(supplier, 'journey-0002', '您好，1500件可以做，交期30天');
  await b.see('the answer in English', (m) => m.senderOrgId === supplier.me.org!.id && m.translations.en?.status === 'DONE');

  // --- requirement sheet
  await buyer.put(`/conversations/${id}/spec`, { baseVersion: 0, locale: 'en', fields: { product: 'Canvas tote', quantity: 1500 } }).expect(200);
  await buyer.put(`/conversations/${id}/spec`, { baseVersion: 0, locale: 'en', fields: { product: 'Other' } }).expect(409);
  const fields = { product: 'Canvas tote', quantity: 1500, materials: '12安帆布' };
  await supplier.put(`/conversations/${id}/spec`, { baseVersion: 1, locale: 'zh', fields }).expect(200);
  await s.see('the sheet in Chinese', (m) => m.card?.type === 'SPEC' && m.card.spec?.translations.zh?.product);
  await b.see('the factory\'s change in English', (m) => m.card?.type === 'SPEC' && m.card.spec?.version === 2 && m.card.changed.join() === 'materials' && m.card.spec.translations.en?.materials);

  // --- design, approved by both
  const sketch = await sharp({ create: { width: 30, height: 30, channels: 3, background: '#1b2a4a' } }).png().toBuffer();
  const uploadedFileId = (await supplier.upload(`/conversations/${id}/files`, sketch, 'tote.png').expect(201)).body.id as string;
  const design = (await supplier.post(`/conversations/${id}/designs`, { title: '正面图', locale: 'zh', uploadedFileId }).expect(201)).body as DesignView;
  const version = design.versions[0]!.id;
  await buyer.post(`/design-versions/${version}/approve`).expect(201);
  await supplier.post(`/design-versions/${version}/approve`).expect(201);
  for (const w of both) {
    await w.see('the agreed design', system('DESIGN_AGREED'));
    await w.see('the design card with both approvals', (m) => m.card?.type === 'DESIGN' && m.card.design?.agreedVersionId === version);
  }

  // --- offer, counteroffer, agreement
  const offer: QuoteInput = {
    currency: 'USD', items: [{ description: '帆布托特包', quantity: 1500, unitPrice: 450, productId: product.id }], designVersionIds: [version], fees: [{ kind: 'MOLD', label: 'Logo', amount: 12_000 }], shippingCost: 30_001, incoterm: 'FOB', incotermPlace: 'Ningbo', leadTimeDays: 30,
    validUntil: new Date(Date.now() + 7 * 86_400_000).toISOString(), milestones: [{ label: 'DEPOSIT', percent: 30 }, { label: 'BEFORE_SHIPMENT', percent: 70 }], note: '价格含标志', specVersion: ((await supplier.get(`/conversations/${id}`)).body as ConversationDetail).spec?.version ?? 0,
  };
  const quote = (await supplier.post(`/conversations/${id}/quotes`, offer).expect(201)).body as QuoteView;
  await b.see('the offer', (m) => m.card?.type === 'QUOTE' && m.card.quote?.waitingFor === 'BUYER' && m.card.quote.revisions[0]!.total === 717_001 && m.card.quote.revisions[0]!.translations.en?.['价格含标志'] && m.card.quote.revisions[0]!.translations.en['帆布托特包']);
  await buyer.post(`/quotes/${quote.id}/revisions`, { ...offer, items: [{ description: 'Canvas tote', quantity: 1500, unitPrice: 421, productId: product.id }], note: 'Could you do 4.21?', baseVersion: 1 }).expect(201);
  const total = 1500 * 421 + 12_000 + 30_001;
  await s.see('the counteroffer', (m) => m.card?.type === 'QUOTE' && m.card.version === 2 && m.card.quote?.waitingFor === 'SUPPLIER' && m.card.quote.revisions[0]!.total === total);
  await supplier.post(`/quotes/${quote.id}/accept`, { version: 1 }).expect(409);
  const { orderId } = (await supplier.post(`/quotes/${quote.id}/accept`, { version: 2 }).expect(201)).body as { orderId: string };
  for (const w of both) {
    await w.see('the agreement', system('QUOTE_ACCEPTED', quote.number));
    await w.see('both quote cards closed', (m) => m.card?.type === 'QUOTE' && m.card.version === 1 && m.card.quote?.status === 'ACCEPTED' && m.card.quote.orderId === orderId);
    await w.see('the order', (m) => m.card?.type === 'ORDER' && m.card.order?.id === orderId && m.card.order.total === total);
  }

  // --- order
  const order = async (u: TestUser) => (await u.get(`/orders/${orderId}`).expect(200)).body as OrderDetail;
  const placed = await order(buyer);
  expect(placed).toMatchObject({ status: 'AWAITING_PAYMENT', stage: 'PLACED', total, spec: fields, designs: [{ versionId: version, title: '正面图', version: 1, image: { url: `/api/files/${uploadedFileId}`, isAi: false }, addedAt: null }], designsToAdd: [], quoteNumber: quote.number, conversationId: id, terms: { incoterm: 'FOB', place: 'Ningbo', note: 'Could you do 4.21?' }, items: [{ title: { en: 'Harbor tote', zh: '港湾托特包' }, description: 'Canvas tote', quantity: 1500, unitPrice: 421 }] });
  expect(placed.payments.map((p) => [p.label, p.amount, p.status, p.provider])).toEqual([['DEPOSIT', Math.floor(total * 0.3), 'DUE', 'SIMULATED'], ['BEFORE_SHIPMENT', total - Math.floor(total * 0.3), 'DUE', 'SIMULATED']]);
  const [deposit, final] = placed.payments;
  const pay = (paymentId: string, idempotencyKey: string) => buyer.post(`/orders/${orderId}/pay`, { paymentId, idempotencyKey });
  const move = (u: TestUser, stage: OrderStage, more: object = {}) => u.post(`/orders/${orderId}/stage`, { stage, ...more });

  await move(supplier, 'SAMPLE_PRODUCTION').expect(409);
  await pay(final!.id, 'journey-final').expect(409);
  await Promise.all([pay(deposit!.id, 'journey-deposit').expect(201), pay(deposit!.id, 'journey-deposit').expect(201)]);
  await buyer.post(`/orders/${orderId}/address`, { address: { recipient: 'Maria Lopez', phone: '+1 555 0100', line1: '1 Pier Road', city: 'Oakland', postalCode: '94607', country: 'US' } }).expect(201);

  const steps: [TestUser, OrderStage][] = [
    [buyer, 'DESIGN_APPROVED'], [supplier, 'SAMPLE_PRODUCTION'], [buyer, 'SAMPLE_APPROVED'], [supplier, 'PRODUCTION'], [supplier, 'INSPECTION'], [supplier, 'PACKING'],
  ];
  for (const [who, stage] of steps) {
    await move(who === buyer ? supplier : buyer, stage).expect(403);
    expect((await order(who)).nextStage).toBe(stage);
    await move(who, stage).expect(201);
    for (const w of both) await w.see(`stage ${stage}`, system('ORDER_STAGE', stage));
  }
  const parcel = { carrier: 'COSCO', trackingNumber: 'COSU123456' };
  await move(supplier, 'SHIPPED', parcel).expect(409);
  await pay(final!.id, 'journey-final').expect(201);
  await move(supplier, 'SHIPPED', parcel).expect(201);
  for (const w of both) await w.see('the shipped order', (m) => m.card?.type === 'ORDER' && m.card.order?.status === 'SHIPPED');
  const review = (rating: number) => buyer.post(`/products/${product.id}/reviews`, { orderId, rating, body: 'Strong seams, arrived on time' });
  await review(5).expect(409);
  await move(buyer, 'DELIVERED').expect(201);
  for (const w of both) await w.see('the delivered order', (m) => m.card?.type === 'ORDER' && m.card.order?.status === 'DELIVERED');

  // --- review
  await supplier.post(`/products/${product.id}/reviews`, { orderId, rating: 5, body: 'We are great' }).expect(404);
  await review(5).expect(201);
  await review(1).expect(409);
  expect((await t.guest.get(`/products/${product.slug}/reviews`)).body.items).toMatchObject([{ author: 'Maria L.', rating: 5 }]);
  for (const u of [buyer, supplier]) {
    const done = await order(u);
    expect(done).toMatchObject({ status: 'DELIVERED', stage: 'DELIVERED', nextStage: null, canCancel: false, ...parcel });
    expect(done.events.map((e) => e.stage)).toEqual(STAGE_FLOW.WHOLESALE);
    expect(done.payments.every((p) => p.status === 'PAID')).toBe(true);
  }

  // --- the thread tells the story once, in the same order, to both
  const story = [
    'PRODUCT', 'TEXT', 'TEXT', 'SPEC', 'SPEC', 'DESIGN', 'DESIGN_APPROVED', 'DESIGN_APPROVED', 'DESIGN_AGREED', 'QUOTE', 'QUOTE', 'QUOTE_ACCEPTED', 'ORDER', 'PAYMENT_MADE',
    ...steps.map(([, stage]) => stage), 'PAYMENT_MADE', 'SHIPPED', 'DELIVERED',
  ];
  const told = (list: MessageView[]) => list.map((m) => m.system?.params.stage ?? m.system?.event ?? m.kind);
  const saved = ((await buyer.get(`/conversations/${id}/messages?limit=100`)).body as MessagePage).items;
  expect(told(saved)).toEqual(story);
  expect(saved.map((m) => m.seq)).toEqual(story.map((_, i) => i + 1));
  // The product card is saved with the conversation itself, before anyone has it open.
  for (const w of both) await until(() => w.list().filter((m) => m.seq > 1).length === story.length - 1);
  for (const w of both) expect(told(w.list().filter((m) => m.seq > 1))).toEqual(story.slice(1));
  for (const w of both) expect(w.changes.every((c) => c.conversationId === id)).toBe(true);

  // --- each side is told about what the other did, once
  const count = (w: typeof b, type: string) => w.notices.filter((m) => m.type === type).length;
  await until(() => count(s, 'PAYMENT_MADE') === 2 && count(b, 'ORDER_UPDATED') === 5 && count(s, 'ORDER_UPDATED') === 4);
  const summary = (w: typeof b) => Object.fromEntries(['QUOTE_RECEIVED', 'QUOTE_ACCEPTED', 'DESIGN_APPROVED', 'PAYMENT_MADE', 'ORDER_UPDATED'].map((type) => [type, count(w, type)]));
  expect(summary(b)).toEqual({ QUOTE_RECEIVED: 1, QUOTE_ACCEPTED: 1, DESIGN_APPROVED: 1, PAYMENT_MADE: 0, ORDER_UPDATED: 5 });
  // The factory's four: the address, the design, the sample and the delivery.
  expect(summary(s)).toEqual({ QUOTE_RECEIVED: 1, QUOTE_ACCEPTED: 0, DESIGN_APPROVED: 1, PAYMENT_MADE: 2, ORDER_UPDATED: 4 });
  expect(count(b, 'NEW_MESSAGE') > 0 && count(s, 'NEW_MESSAGE') > 0).toBe(true);
  expect([x.list(), x.notices, x.changes]).toEqual([[], [], []]);
  await outsider.get(`/orders/${orderId}`).expect(404);
  await outsider.get(`/conversations/${id}`).expect(404);
}, 60_000);
