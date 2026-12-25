import type { SpecFields } from '@zelo/shared';
import type { ConversationSeed } from './types.js';

const base: SpecFields = {
  product: '帆布托特包，带里袋', quantity: 1500, dimensions: '38 x 42 x 10厘米，提手60厘米', materials: '12安本白帆布，约410克/平方米；里袋用YKK 5号尼龙拉链',
  colors: '本白', logo: '正面单色丝印，深绿色，宽18厘米', destination: '美国波特兰',
};
const baseTr = {
  product: 'Canvas tote bag with inside pocket', dimensions: '38 x 42 x 10 cm, handles 60 cm', materials: '12 oz natural canvas, about 410 gsm; YKK #5 nylon zip on the inside pocket',
  colors: 'Natural', logo: 'One-colour screen print on the front, dark green, 18 cm wide', destination: 'Portland, USA',
};
/** Each side edits the same sheet in its own language, so a later version mixes both. */
const second: SpecFields = { ...base, dimensions: '38 x 42 x 10 cm, handles 65 cm', packaging: 'Folded, paper hangtag, no individual plastic bag' };
const third: SpecFields = { ...second, packaging: '折叠，挂纸吊牌（买方提供），不要单独塑料袋', targetPrice: { amount: 295, currency: 'USD' }, notes: '交期25天，从确认产前样当天起算。' };

const item = (unitPrice: number) => [{ description: '12 oz canvas tote, printed, with zip pocket / 12安帆布托特包，含丝印和拉链里袋', quantity: 1500, unitPrice }];
const terms = {
  currency: 'USD' as const, fees: [{ kind: 'CUSTOM' as const, label: 'Screen fee / 丝印网版费', amount: 4500 }], incoterm: 'FOB' as const, place: 'Nansha', placeTr: '南沙', validDays: 14,
  milestones: [{ label: 'DEPOSIT' as const, percent: 30 }, { label: 'BALANCE' as const, percent: 70 }],
};

/** The showpiece: from first question to bulk production, with a price negotiation and a lead time misunderstanding cleared up. */
export const TOTE: ConversationSeed = {
  key: 'tote', buyer: 'nora', supplier: 'jamie', subject: 'Canvas tote with logo, 1,500 pcs', product: 'white-cotton-tote', unread: { jamie: 1, leo: 1 },
  entries: [
    { kind: 'product', from: 'nora', at: [38, '17:20'] },
    {
      kind: 'text', from: 'nora', at: [38, '17:24'],
      text: "Hi, I run Fernhollow Goods, a small label in Portland. I like this tote but I need a heavier version with our logo. Could you make it in 12 oz natural canvas? The first order would be 1,500 pcs, and if it sells we'd need about 15,000 a year.",
      tr: '您好，我在波特兰经营一个小品牌，叫Fernhollow Goods。这款托特包我很喜欢，不过想要更厚实的版本，并印上我们的logo。可以用12安本白帆布做吗？首单1500个，卖得好的话一年大概要1.5万个。',
    },
    {
      kind: 'text', from: 'jamie', at: [37, '01:35'],
      text: 'Nora您好，我是禾屿的业务陈嘉敏。12安本白帆布可以做，克重约410克/平方米，比页面上这款厚很多。1500个没问题，一年能到1.5万个的话，单价还可以再谈。请问包的尺寸、提手长度，还有logo是几个颜色？',
      tr: "Hi Nora, I'm Jamie Chen, sales at Heyu. We can make it in 12 oz natural canvas. That is about 410 gsm, much heavier than the one on this page. 1,500 pcs is no problem, and if you reach 15,000 a year there is room to talk about the unit price. Could you tell me the bag size, the handle length, and how many colours your logo has?",
    },
    {
      kind: 'text', from: 'nora', at: [37, '01:52'],
      text: "38 x 42 x 10 cm, with handles long enough for the shoulder, about 60 cm each. The logo is one colour, dark green, screen printed on the front, 18 cm wide. I'd also like a zipped pocket inside, YKK #5 if possible.",
      tr: '尺寸38 x 42 x 10厘米，提手要能上肩，每根60厘米左右。logo是单色，深绿，丝印在正面，宽18厘米。里面还想加一个拉链袋，拉链最好用YKK 5号。',
    },
    {
      kind: 'text', from: 'jamie', at: [37, '02:20'],
      text: '收到。里袋用YKK 5号尼龙拉链没问题，本白布带有现货。单色丝印收一次网版费，返单不再收。我先把要求整理成规格单，您看看有没有漏的。',
      tr: "Got it. A YKK #5 nylon zip for the inside pocket is fine, and we have the natural tape in stock. For the one-colour print we charge the screen fee once, not again on reorders. I'll put everything into a spec sheet so you can check whether anything is missing.",
    },
    { kind: 'spec', from: 'jamie', at: [37, '03:05'], fields: base, tr: baseTr },
    {
      kind: 'text', from: 'nora', at: [37, '17:40'],
      text: 'This looks right. Two changes, please: make the handles 65 cm, and fold each bag with a paper hangtag, no individual plastic bag.',
      tr: '没问题，有两处要改：提手改成65厘米；每个包折好、挂纸吊牌，不要单独的塑料袋。',
    },
    { kind: 'spec', from: 'nora', at: [37, '17:48'], fields: second, tr: { dimensions: '38 x 42 x 10厘米，提手65厘米', packaging: '折叠，挂纸吊牌，不要单独塑料袋' } },
    {
      kind: 'sample', from: 'nora', at: [37, '17:55'], quantity: 2,
      note: 'Please send 2 of the blank ones from stock so we can check the stitching. The custom sample can come later.',
      tr: '请先寄2个现货空白款，我们看看车缝做工。定制样后面再打。',
    },
    {
      kind: 'text', from: 'jamie', at: [36, '01:15'],
      text: '好的，规格单已更新。样品请在平台上下单，付款后第二天寄出，快递到波特兰一般5到7天。',
      tr: 'Sure, I have seen the updated spec sheet. Please place the sample order on the platform. It ships the day after payment, and courier to Portland usually takes 5 to 7 days.',
    },
    {
      kind: 'text', from: 'nora', at: [29, '18:30'],
      text: 'The samples arrived. The stitching is straight and the corners are neat. Does your price include a woven side label, or is that extra?',
      tr: '样品收到了，车缝很直，边角也干净。请问报价里包含侧面织唛吗，还是另外收费？',
    },
    {
      kind: 'text', from: 'jamie', at: [28, '01:20'],
      text: '侧标包含在单价里，您提供图稿就行。我现在按1500个给您报价，丝印、里袋、吊牌都算进去。',
      tr: "The side label is included in the unit price, just send us the artwork. I'm quoting 1,500 pcs for you now, with the print, inside pocket and hangtag all counted in.",
    },
    {
      kind: 'quote', from: 'jamie', at: [28, '02:10'],
      body: { ...terms, items: item(325), leadTimeDays: 30, note: '单价含单色丝印、YKK 5号拉链里袋、侧标和纸吊牌。', noteTr: 'Unit price includes the one-colour print, inside pocket with YKK #5 zip, side label and paper hangtag.' },
    },
    {
      kind: 'text', from: 'nora', at: [28, '18:05'],
      text: "Thanks for the clear quote. $3.25 is over what we planned. We can do $2.80 for 1,500 pcs, and I'd like delivery in 25 days if you can manage it.",
      tr: '谢谢，报价很清楚。3.25美元超出我们的预算了。1500个我们能接受2.80美元，另外希望25天能交货，看您这边是否安排得过来。',
    },
    {
      kind: 'quote', from: 'nora', at: [28, '18:12'],
      body: { ...terms, items: item(280), leadTimeDays: 25, note: 'We can confirm this week at $2.80.', noteTr: '2.80美元的话，我们这周就能确认。' },
    },
    {
      kind: 'text', from: 'jamie', at: [27, '01:40'],
      text: '2.80美元做不下来，12安的布料成本就占了一大半。吊牌由您那边提供的话，2.95美元可以做，25天交货也能安排。',
      tr: "We can't get down to $2.80. The 12 oz fabric alone is more than half of the cost. If you supply the hangtags, $2.95 is possible, and we can arrange delivery in 25 days.",
    },
    {
      kind: 'text', from: 'nora', at: [27, '02:05'],
      text: "$2.95 works, and we'll print the hangtags here. So if I pay the deposit today, the bags leave your factory 25 days from now, right?",
      tr: '2.95美元可以，吊牌我们自己印。那我今天付定金的话，从现在算起25天后包就出厂，对吗？',
    },
    {
      kind: 'text', from: 'jamie', at: [27, '02:16'],
      text: '不是从付定金那天算，是从您确认产前样那天开始算25天。产前样要先打好寄给您，大概需要两周。这一点我在规格单里写清楚，免得后面误会。',
      tr: "Not from the day you pay the deposit. The 25 days start on the day you approve the pre-production sample. We need to make that sample and send it to you first, which takes about two weeks. I'll write this into the spec sheet so there is no confusion later.",
    },
    {
      kind: 'text', from: 'nora', at: [27, '02:24'],
      text: "Ah, I misread that, thank you for catching it. 25 days from sample approval still works for our launch.",
      tr: '啊，是我理解错了，谢谢您提醒。从确认样品起25天，还是赶得上我们上新。',
    },
    {
      kind: 'spec', from: 'jamie', at: [27, '02:40'],
      fields: third,
      tr: { packaging: 'Folded, paper hangtag (supplied by the buyer), no individual plastic bag', notes: 'Lead time is 25 days, counted from the day the pre-production sample is approved.' },
    },
    {
      kind: 'quote', from: 'jamie', at: [27, '02:50'],
      body: { ...terms, items: item(295), leadTimeDays: 25, leadTimeFrom: 'SAMPLE_APPROVAL', note: '吊牌由买方提供。交期25天，从确认产前样当天起算。', noteTr: 'Hangtags supplied by the buyer. Lead time is 25 days, counted from the day the pre-production sample is approved.' },
    },
    { kind: 'accept', from: 'nora', at: [27, '18:00'], order: 'tote' },
    { kind: 'pay', from: 'nora', at: [27, '18:04'], sequence: 1 },
    {
      kind: 'text', from: 'nora', at: [27, '18:20'],
      text: 'Deposit paid. The green is Pantone 3435 C. Please centre the logo and keep it 12 cm below the top edge.',
      tr: '定金付好了。绿色是潘通3435 C。logo请左右居中，距离袋口12厘米。',
    },
    {
      kind: 'text', from: 'jamie', at: [26, '02:00'],
      text: '好的，按潘通3435 C调墨，logo居中，距袋口12厘米。明天开始打产前样，做好先拍照给您看。',
      tr: "Will do. We'll mix the ink to Pantone 3435 C and centre the logo 12 cm below the top edge. The pre-production sample starts tomorrow, and I'll send you photos as soon as it is ready.",
    },
    { kind: 'stage', from: 'jamie', at: [25, '01:10'], stage: 'SAMPLE_PRODUCTION' },
    {
      kind: 'text', from: 'jamie', at: [19, '03:00'],
      text: '产前样做好了，今天寄出，一共2个，一个您留底，一个请签字寄回给我们。',
      tr: "The pre-production samples are done and ship today. There are 2 of them: one for you to keep, and one to sign and send back to us.",
    },
    {
      kind: 'text', from: 'nora', at: [12, '19:00'],
      text: 'Approved! The print is crisp and the pocket zip runs smoothly. One small thing: the side label sits about 2 mm too low, please watch that in bulk.',
      tr: '样品通过！印花很清晰，里袋拉链也顺滑。有个小问题：侧标位置偏低了约2毫米，大货时请注意。',
    },
    { kind: 'stage', from: 'nora', at: [12, '19:05'], stage: 'SAMPLE_APPROVED' },
    {
      kind: 'text', from: 'jamie', at: [11, '01:25'],
      text: '谢谢Nora！侧标已经跟车间交代了，做了定位模板，误差控制在1毫米以内。今天开始裁布。',
      tr: "Thank you, Nora! I've told the sewing floor about the side label. They made a positioning template, so it will stay within 1 mm. Cutting starts today.",
    },
    { kind: 'stage', from: 'jamie', at: [11, '06:00'], stage: 'PRODUCTION' },
    {
      kind: 'text', from: 'leo', at: [4, '02:15'],
      text: 'Nora您好，我是嘉敏的同事立豪，负责跟单。大货已经上线，1500个全部裁好，车好600个，预计10天后可以验货。',
      tr: "Hi Nora, I'm Leo, Jamie's colleague, and I follow up orders. The big goods are already online. All 1,500 are cut, 600 are sewn, and inspection is expected in 10 days.",
      // The word-for-word reading of 大货 and 上线 is the classic mistake in this trade.
      correction: { by: 'leo', text: "Hi Nora, I'm Leo, Jamie's colleague, and I look after your order. Bulk production is on the sewing line. All 1,500 pcs are cut, 600 are sewn, and we expect to be ready for inspection in 10 days." },
    },
    {
      kind: 'text', from: 'nora', at: [3, '18:40'],
      text: 'Hi Leo, great progress. Could you send a few photos of the finished bags before they are packed?',
      tr: '立豪您好，进度很不错。装箱前可以发几张成品照片给我吗？',
    },
    {
      kind: 'text', from: 'jamie', at: [2, '01:30'],
      text: '没问题，验货那天我们拍正面、里袋和侧标，发到这里给您看。',
      tr: "No problem. On inspection day we'll photograph the front, the inside pocket and the side label, and post them here for you.",
    },
    {
      kind: 'text', from: 'nora', at: 130,
      text: 'Perfect. One more question: if we reorder 3,000 for autumn, can you hold $2.95, or would it come down?',
      tr: '太好了。还有个问题：如果秋季返单3000个，单价还是2.95美元吗，还是可以再低一点？',
    },
  ],
};
