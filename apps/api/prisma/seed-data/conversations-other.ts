import type { ConversationSeed, RfqSeed } from './types.js';

export const SNEAKER_RFQ: RfqSeed = {
  key: 'court-sneakers', from: 'nora', at: [5, '19:00'], closesInDays: 9, locale: 'en',
  title: 'Low-top court sneakers for spring, 600 pairs',
  titleTr: '春季低帮休闲板鞋，600双',
  details: 'White and taupe low-top with an orange heel tab and our one-colour logo on the tongue. We do not own a sole mould and would rather use one you already have. Please quote 600 pairs with your lead time, and tell us the price of one sample pair.',
  detailsTr: '白色拼灰褐色低帮鞋，后跟片橙色，鞋舌印我们的单色logo。我们没有大底模具，希望直接用您现有的大底。请按600双报价并注明交期，另外告诉我们一双样品鞋的价格。',
  fields: {
    product: 'Low-top court sneaker', quantity: 600, materials: 'Leather or synthetic upper, rubber cupsole', colors: 'White and taupe, orange heel tab', sizes: 'EU 37-44, mixed',
    logo: 'One-colour print on the tongue', packaging: 'Shoe box, 12 pairs per carton', targetPrice: { amount: 1700, currency: 'USD' }, destination: 'Portland, Oregon, USA',
  },
  fieldsTr: {
    product: '低帮休闲板鞋', materials: '真皮或合成革鞋面，橡胶杯型底', colors: '白拼灰褐，橙色后跟片', sizes: '欧码37-44，混码',
    logo: '鞋舌单色印标', packaging: '鞋盒，每箱12双', destination: '美国俄勒冈州波特兰',
  },
};

const thirtySeventy = [{ label: 'DEPOSIT' as const, percent: 30 }, { label: 'BALANCE' as const, percent: 70 }];

/** Open quote, waiting for the buyer. */
const CAPS: ConversationSeed = {
  key: 'caps', buyer: 'nora', supplier: 'xiaolin', subject: 'Trucker caps with 3D logo', product: 'white-black-trucker-cap', unread: { nora: 2 },
  entries: [
    { kind: 'product', from: 'nora', at: [6, '20:05'] },
    {
      kind: 'text', from: 'nora', at: [6, '20:08'],
      text: 'Hi, we want trucker caps for a summer pop-up shop. 600 pcs, white front with black mesh, and our logo in raised 3D embroidery. Does that work on the foam front?',
      tr: '您好，我们夏天要开快闪店，想订卡车帽。600顶，白前片配黑网，logo做3D立体绣。海绵前片能做吗？',
    },
    {
      kind: 'text', from: 'xiaolin', at: [5, '01:10'],
      text: '可以做。海绵上直接绣容易陷下去，我们会在里面加一层无纺衬。3D立体绣的笔画不能细于3毫米，麻烦把logo的矢量文件发来看看。',
      tr: "Yes, we can. Stitches tend to sink into bare foam, so we add a layer of non-woven backing inside. Strokes can't be thinner than 3 mm for 3D embroidery. Could you send me the vector file of your logo?",
    },
    {
      kind: 'text', from: 'nora', at: [5, '01:32'],
      text: 'The letters are 5 mm wide, but the line under them is only 1.5 mm. Can the letters be 3D and the line flat?',
      tr: '字母笔画宽5毫米，但下面那条线只有1.5毫米。字母做3D立体绣、线做平绣可以吗？',
    },
    {
      kind: 'text', from: 'xiaolin', at: [5, '01:55'],
      text: '可以，这样绣出来更清楚。3D立体绣加平绣，每顶加0.15美元。',
      tr: 'Yes, and it will look cleaner that way. 3D plus flat embroidery adds $0.15 per cap.',
    },
    {
      kind: 'text', from: 'nora', at: [4, '18:20'],
      text: "That's fine. We need two sizes: 400 in 56-58 cm and 200 in 59-60 cm.",
      tr: '可以。要两个尺码：56-58厘米400顶，59-60厘米200顶。',
    },
    {
      kind: 'text', from: 'xiaolin', at: [3, '01:05'],
      text: '好的，合计600顶。绣花稿确认后18天出货，一共5箱。您走海运还是空运？',
      tr: 'Good, 600 caps in total. They ship 18 days after you approve the embroidery artwork, 5 cartons in all. Would you like sea or air freight?',
    },
    {
      kind: 'text', from: 'nora', at: [3, '18:45'],
      text: 'Air, please. We open in 7 weeks and I want some margin. Could you quote with freight to Portland included?',
      tr: '走空运吧。我们7周后开业，想留点余量。报价能把到波特兰的运费一起算进去吗？',
    },
    {
      kind: 'text', from: 'xiaolin', at: [2, '01:20'],
      text: '没问题，按DAP到波特兰给您报。空运门到门7天左右，进口关税由您那边承担。我跟货代核一下运费就发给您。',
      tr: "No problem, I'll quote DAP Portland. Air freight takes about 7 days door to door, and import duty is on your side. I'll check the rate with our forwarder and send it over.",
    },
    {
      kind: 'text', from: 'nora', at: [2, '01:41'],
      text: 'Understood about the duty. Thanks for saying it up front.',
      tr: '关税的事明白，谢谢您提前说清楚。',
    },
    {
      kind: 'quote', from: 'xiaolin', at: 420,
      body: {
        currency: 'USD', items: [{ description: 'Trucker cap, white and black, 3D and flat embroidery / 卡车帽，白配黑，立体加平绣', quantity: 600, unitPrice: 325 }],
        fees: [{ kind: 'CUSTOM', label: 'Embroidery digitising / 绣花打版费', amount: 3000 }], shippingCost: 28_600, incoterm: 'DAP', place: 'Portland', placeTr: '波特兰', leadTimeDays: 18, validDays: 10, milestones: thirtySeventy,
        note: '打版费只收一次，返单不再收。', noteTr: 'The digitising fee is charged once and not again on reorders.',
      },
    },
    {
      kind: 'text', from: 'xiaolin', at: 412,
      text: '报价发您了，单价3.25美元，运费286美元，已含派送。10天内有效。您确认后，我先绣一顶拍照给您看。',
      tr: "I've sent the quote: $3.25 per cap and $286 for freight, delivery included. It is valid for 10 days. Once you confirm, I'll embroider one cap first and send you photos.",
    },
  ],
};

/** Still talking: spec sheet saved, sample next. */
const HENLEY: ConversationSeed = {
  key: 'henley', buyer: 'nora', supplier: 'weiqiang', subject: 'Linen-look shirts for summer', product: 'off-white-linen-henley',
  entries: [
    { kind: 'product', from: 'nora', at: [8, '19:10'] },
    {
      kind: 'text', from: 'nora', at: [8, '19:12'],
      text: "Hello, is this shirt real linen? I'm looking for a summer shirt for our shop, about 300 pcs in off-white and sage.",
      tr: '您好，这款是真亚麻吗？我们店想上一款夏季衬衫，米白和鼠尾草绿，一共300件左右。',
    },
    {
      kind: 'text', from: 'weiqiang', at: [7, '01:30'],
      text: '您好，不是纯麻，是30%亚麻加70%粘胶，手感接近亚麻，没那么容易皱。纯麻也能做，每件大约贵2.20美元。',
      tr: 'Hello, it is not pure linen. It is 30% linen and 70% viscose, so it feels close to linen but creases less. We can also make it in pure linen for about $2.20 more per piece.',
    },
    {
      kind: 'text', from: 'nora', at: [7, '01:48'],
      text: 'The blend is fine for us. How much does it shrink? Our last supplier told us 3% and it was closer to 6%.',
      tr: '混纺就可以。缩水率是多少？上一家供应商说3%，实际接近6%。',
    },
    {
      kind: 'text', from: 'weiqiang', at: [7, '02:10'],
      text: '我们裁前先水洗，缩水控制在3%以内。产前样会附水洗前后的尺寸表，您也可以按自己的洗法再测一遍。',
      tr: 'We wash the fabric before cutting, which keeps shrinkage within 3%. The pre-production sample comes with measurements from before and after washing, and you can test it again your own way.',
    },
    {
      kind: 'text', from: 'nora', at: [6, '18:05'],
      text: 'Good to hear. 150 pcs per colour, sizes S to XL in a 1:2:2:1 ratio.',
      tr: '那就放心了。每色150件，S到XL，按1:2:2:1配码。',
    },
    {
      kind: 'text', from: 'weiqiang', at: [5, '01:15'],
      text: '明白，每色就是25、50、50、25件。两色合计300件，正好够300件的批发价，每件6.90美元。',
      tr: "Understood, so that is 25, 50, 50 and 25 pcs in each colour. The two colours come to 300 pcs, which just reaches the 300-piece price of $6.90 each.",
    },
    {
      kind: 'spec', from: 'nora', at: [5, '18:30'],
      fields: { product: 'Band-collar linen-look shirt', quantity: 300, materials: '30% linen, 70% viscose, 170 gsm, pre-washed', colors: 'Off-white, sage', sizes: 'S to XL, ratio 1:2:2:1', logo: 'Woven label at the back of the neck', destination: 'Portland, USA' },
      tr: { product: '小立领亚麻感短袖', materials: '30%亚麻，70%粘胶，170克/平方米，已预缩', colors: '米白、鼠尾草绿', sizes: 'S到XL，比例1:2:2:1', logo: '后领织唛', destination: '美国波特兰' },
    },
    {
      kind: 'text', from: 'nora', at: [5, '18:34'],
      text: 'I saved a spec sheet. Could you swap the buttons for coconut shell? The plastic ones look a bit shiny.',
      tr: '规格单我存好了。纽扣可以换成椰壳扣吗？塑料扣看着有点亮。',
    },
    {
      kind: 'text', from: 'weiqiang', at: [4, '01:20'],
      text: '可以，椰壳扣有现货，每件加0.08美元。织唛请把图稿发来，做好大约需要7天。',
      tr: 'Sure. Coconut shell buttons are in stock and add $0.08 per piece. Please send the artwork for the woven label. It takes about 7 days to make.',
    },
    {
      kind: 'text', from: 'nora', at: [3, '19:20'],
      text: "I'll send the label artwork this week. Can I get a sample in size M first?",
      tr: '织唛图稿我这周发。可以先打一件M码样衣吗？',
    },
    {
      kind: 'text', from: 'weiqiang', at: [2, '01:25'],
      text: '可以，样衣13美元，运费另算。用现货面料打，5天左右寄出。您下样品单时备注椰壳扣就行。',
      tr: 'Yes. The sample is $13 plus shipping. We make it from fabric in stock and it leaves in about 5 days. Just write coconut buttons in the note when you place the sample order.',
    },
  ],
};

const RFQ_LIBU: ConversationSeed = {
  key: 'rfq-libu', buyer: 'nora', supplier: 'zhipeng', subject: SNEAKER_RFQ.title, rfq: SNEAKER_RFQ.key,
  entries: [
    { kind: 'rfq', from: 'nora', at: SNEAKER_RFQ.at },
    {
      kind: 'text', from: 'zhipeng', at: [4, '01:12'],
      text: 'Nora您好，我是砺步的蔡志鹏。您要的鞋型和我们的LB-S118基本一样，大底是现成模具，不收模具费。鞋面用合成革还是牛皮？',
      tr: "Hi Nora, I'm Cai Zhipeng from Libu. The shoe you describe is almost the same as our LB-S118. We already have the sole mould, so there is no mould fee. Would you like synthetic leather or cow leather for the upper?",
    },
    {
      kind: 'text', from: 'nora', at: [4, '01:30'],
      text: 'Cow leather for the upper, please. A synthetic lining is OK.',
      tr: '鞋面用牛皮，内里合成革可以。',
    },
    {
      kind: 'text', from: 'zhipeng', at: [4, '02:05'],
      text: '好的。600双，合成革每双13.20美元，牛皮每双15.80美元。我按牛皮给您报。',
      tr: "Got it. For 600 pairs, synthetic is $13.20 a pair and cow leather is $15.80 a pair. I'll quote you for cow leather.",
    },
    {
      kind: 'text', from: 'nora', at: [4, '18:15'],
      text: 'Thanks. We need the shoes in Portland in about 10 weeks. Is that realistic?',
      tr: '谢谢。鞋子大概10周后要到波特兰，来得及吗？',
    },
    {
      kind: 'text', from: 'zhipeng', at: [3, '01:20'],
      text: '来得及，但不宽裕。样品鞋10天，大货35天，海运约25天，加起来正好70天。样品最好这周就定。',
      tr: 'It works, but there is not much slack. Sample pair 10 days, bulk 35 days, sea freight about 25 days, which adds up to exactly 70 days. It would be best to confirm the sample this week.',
    },
    {
      kind: 'quote', from: 'zhipeng', at: [3, '02:00'],
      body: {
        currency: 'USD', items: [{ description: 'Low-top sneaker LB-S118, cow leather, printed tongue / 低帮休闲鞋LB-S118，牛皮鞋面，鞋舌印标', quantity: 600, unitPrice: 1580 }],
        fees: [{ kind: 'SAMPLE', label: 'Sample pair / 样品鞋', amount: 3200 }], incoterm: 'FOB', place: 'Xiamen', placeTr: '厦门', leadTimeDays: 35, validDays: 15, milestones: thirtySeventy,
        note: '用现有大底，不收模具费。下大货后退还样品费。', noteTr: 'Uses our existing sole, no mould fee. The sample cost is refunded once you place the bulk order.',
      },
    },
    {
      kind: 'text', from: 'nora', at: [3, '18:25'],
      text: "Very clear, thank you. I'm waiting for the other quotes and will decide by the end of the week.",
      tr: '很清楚，谢谢。我还在等另外几家的报价，周末前定下来。',
    },
    {
      kind: 'text', from: 'zhipeng', at: [2, '01:10'],
      text: '好的，不急。您定了告诉我，样品线我先给您留个位置。',
      tr: "Sure, no rush. Let me know when you decide. I'll keep a slot open for you on the sample line.",
    },
  ],
};

const RFQ_XUANYU: ConversationSeed = {
  key: 'rfq-xuanyu', buyer: 'nora', supplier: 'limin', subject: SNEAKER_RFQ.title, rfq: SNEAKER_RFQ.key, unread: { nora: 1 },
  entries: [
    { kind: 'rfq', from: 'nora', at: SNEAKER_RFQ.at },
    {
      kind: 'text', from: 'limin', at: [4, '03:10'],
      text: '您好，我们主做真皮鞋，这款低帮能做。鞋面用头层牛皮，内里用猪皮，比合成革透气。后跟的橙色有潘通色号吗？',
      tr: 'Hello, we mainly make leather shoes, and we can make this low-top. The upper would be full-grain cow leather with a pigskin lining, which breathes better than synthetic. Do you have a Pantone number for the orange heel tab?',
    },
    {
      kind: 'text', from: 'nora', at: [4, '17:35'],
      text: "Yes, it's Pantone 1585 C. Would you need to open a new sole mould?",
      tr: '有，潘通1585 C。大底需要另外开模吗？',
    },
    {
      kind: 'text', from: 'limin', at: [3, '01:05'],
      text: '不用开模，我们用市面上现成的杯型底，36到45码都有。只是大底上不能加您的logo，logo可以放鞋舌和鞋垫。',
      tr: "No new mould is needed. We use a cupsole that is already on the market, in sizes 36 to 45. We just can't put your logo on the outsole. It can go on the tongue and the insole.",
    },
    {
      kind: 'text', from: 'nora', at: [3, '01:22'],
      text: 'Tongue and insole are enough. Can the 600 pairs be in mixed sizes?',
      tr: '鞋舌和鞋垫就够了。600双可以混码吗？',
    },
    {
      kind: 'text', from: 'limin', at: [3, '01:40'],
      text: '可以随意混码。我们每款120双就起订，第一单想先做300双试卖也行。',
      tr: 'Yes, mix the sizes any way you like. Our minimum is 120 pairs per style, so you could also start with 300 pairs to test the market.',
    },
    {
      kind: 'quote', from: 'limin', at: [2, '02:20'],
      body: {
        currency: 'USD', items: [{ description: 'Low-top sneaker, full-grain leather, pigskin lining / 低帮休闲鞋，头层牛皮，猪皮内里', quantity: 600, unitPrice: 1890 }],
        incoterm: 'FOB', place: 'Ningbo', placeTr: '宁波', leadTimeDays: 40, validDays: 14, milestones: thirtySeventy,
        note: '含鞋盒、拷贝纸和防尘袋。', noteTr: 'Includes shoe box, tissue paper and dust bag.',
      },
    },
    {
      kind: 'text', from: 'limin', at: 510,
      text: '报价您看到了吗？每双18.90美元，用的是真皮内里。样品鞋一双52美元，下大货后退还。',
      tr: 'Have you seen the quote? It is $18.90 a pair with a real leather lining. A sample pair is $52, refunded once you place the bulk order.',
    },
  ],
};

/** Both sides read English, so the live chat would not translate these. Rodrigo has not quoted yet. */
const RFQ_CERRO: ConversationSeed = {
  key: 'rfq-cerropardo', buyer: 'nora', supplier: 'rodrigo', subject: SNEAKER_RFQ.title, rfq: SNEAKER_RFQ.key, unread: { nora: 1 },
  entries: [
    { kind: 'rfq', from: 'nora', at: SNEAKER_RFQ.at },
    { kind: 'text', from: 'rodrigo', at: [5, '19:40'], text: 'Hi Nora, Rodrigo from Cerro Pardo in León. We mostly make boots, but we have done court sneakers with a bought-in cupsole. Is this for the US market only?' },
    { kind: 'text', from: 'nora', at: [5, '20:15'], text: 'Hi Rodrigo. Yes, US only. English and Spanish on the size label would be great.' },
    { kind: 'text', from: 'rodrigo', at: [4, '16:10'], text: 'No problem, we do that for most customers. I need to check the sole price for 600 pairs with our supplier here in the city.' },
    { kind: 'text', from: 'nora', at: [4, '17:50'], text: "Thanks. Trucking from León would save us weeks, so I'd like to see your price even if it's higher." },
    { kind: 'text', from: 'rodrigo', at: [2, '17:30'], text: 'Update: they have the white cupsole in EU 37 to 43. Size 44 takes three more weeks. Would you start without it?' },
    { kind: 'text', from: 'nora', at: [2, '18:20'], text: 'Yes, we can add 44 on the second order.' },
    { kind: 'text', from: 'rodrigo', at: 260, text: "Good, that makes it easier. I'll have the full quote for you tomorrow morning." },
  ],
};

const DAYPACK: ConversationSeed = {
  key: 'daypack', buyer: 'daniel', supplier: 'jamie', subject: 'Round daypack, 500 pcs', product: 'charcoal-woven-backpack', unread: { jamie: 1, leo: 1 },
  entries: [
    { kind: 'product', from: 'daniel', at: [3, '15:02'] },
    {
      kind: 'text', from: 'daniel', at: [3, '15:05'],
      text: "Hi Jamie, we'd like 500 of these in charcoal with our small woven label on the front pocket. What would the price be?",
      tr: '嘉敏您好，这款炭灰色我们想要500个，前袋上加一个我们的小织唛。单价多少？',
    },
    {
      kind: 'text', from: 'jamie', at: [2, '01:10'],
      text: 'Daniel您好，500个每个10.20美元，织唛包含在内。炭灰色现货有380个，剩下的大约12天能补齐。',
      tr: 'Hi Daniel, for 500 pcs it is $10.20 each, woven label included. We have 380 in charcoal in stock, and the rest will take about 12 days.',
    },
    {
      kind: 'text', from: 'daniel', at: [2, '14:20'],
      text: 'Could you send the 380 first and the other 120 when they are ready?',
      tr: '可以先发380个，另外120个做好再发吗？',
    },
    {
      kind: 'text', from: 'jamie', at: [1, '01:18'],
      text: '可以分两批发。380个加好织唛后5天内发出，120个随后补上，每批运费单独算。',
      tr: 'Yes, we can ship in two batches. The 380 leave within 5 days once the labels are on, and the 120 follow. Freight is charged separately for each batch.',
    },
    {
      kind: 'text', from: 'daniel', at: 45,
      text: 'That works. Please send me a quote for 500 with both shipments on it.',
      tr: '可以。请给我发一份500个的报价，把两批运费都列上。',
    },
  ],
};

export const OTHER_CONVERSATIONS: ConversationSeed[] = [CAPS, HENLEY, RFQ_LIBU, RFQ_XUANYU, RFQ_CERRO, DAYPACK];
