import type { AddressInput } from '@zelo/shared';
import type { OrderSeed, ReviewSeed } from './types.js';

/** Invented streets; 555-01xx phone numbers are reserved for fiction. */
export const ADDRESSES: Record<string, AddressInput> = {
  portland: { recipient: 'Nora Whitfield', phone: '+1 503 555 0142', line1: '1180 SE Ashgrove Street', line2: 'Unit 4', city: 'Portland', region: 'OR', postalCode: '97202', country: 'US' },
  toronto: { recipient: 'Daniel Okafor', phone: '+1 416 555 0117', line1: '64 Fennimore Lane', city: 'Toronto', region: 'ON', postalCode: 'M6J 2B7', country: 'CA' },
};

/** Orders from the cart. The tote order comes from its accepted quote, see conversation-tote.ts. */
export const ORDERS: OrderSeed[] = [
  {
    key: 'tote-sample', kind: 'SAMPLE', by: 'nora', supplier: 'heyu', placedAt: [36, '18:00'], address: 'portland', carrier: 'DHL Express', tracking: 'DEMO-4471-2093',
    items: [{ product: 'white-cotton-tote', variant: 1, quantity: 2 }], stages: [[36, '18:02'], [35, '02:00'], [35, '08:30'], [29, '18:10']],
  },
  {
    key: 'loafers', kind: 'RETAIL', by: 'nora', supplier: 'xuanyu', placedAt: [52, '20:11'], address: 'portland', carrier: 'FedEx', tracking: 'DEMO-7710-3358',
    items: [{ product: 'brown-leather-penny-loafers', variant: 1, quantity: 1 }], stages: [[52, '20:13'], [51, '03:00'], [50, '07:20'], [43, '19:00']],
  },
  {
    key: 'crossbody', kind: 'RETAIL', by: 'nora', supplier: 'heyu', placedAt: [18, '17:31'], address: 'portland', carrier: 'DHL Express', tracking: 'DEMO-4471-8820',
    items: [{ product: 'black-camera-crossbody', quantity: 2 }], stages: [[18, '17:33'], [17, '02:10'], [17, '08:00'], [9, '20:40']],
  },
  {
    key: 'winter-hats', kind: 'RETAIL', by: 'nora', supplier: 'yutang', placedAt: [6, '18:50'], address: 'portland', carrier: 'UPS', tracking: 'DEMO-1Z-55021',
    items: [{ product: 'yellow-cable-knit-pom-beanie', quantity: 2 }, { product: 'mustard-yellow-baseball-cap', variant: 1, quantity: 1 }], stages: [[6, '18:52'], [5, '01:40'], [4, '08:15']],
  },
  { key: 'blank-tees', kind: 'RETAIL', by: 'nora', supplier: 'hengzhi', placedAt: 300, address: 'portland', items: [{ product: 'white-crewneck-tee', variant: 1, quantity: 3 }, { product: 'white-crewneck-tee', variant: 2, quantity: 2 }], stages: [] },
  {
    key: 'duffels', kind: 'WHOLESALE', by: 'daniel', supplier: 'tuoyuan', placedAt: [82, '14:05'], address: 'toronto', carrier: 'DHL Express', tracking: 'DEMO-4471-0415',
    items: [{ product: 'tan-canvas-duffel', variant: 0, quantity: 60 }],
    stages: [[82, '14:09'], [80, '02:00'], [79, '09:00'], [68, '17:45']],
  },
  {
    key: 'duffel-trial', kind: 'RETAIL', by: 'yutong', supplier: 'tuoyuan', placedAt: [106, '15:10'], address: 'toronto', carrier: 'DHL Express', tracking: 'DEMO-4471-0098',
    items: [{ product: 'tan-canvas-duffel', variant: 1, quantity: 2 }], stages: [[106, '15:12'], [105, '02:00'], [104, '08:20'], [94, '17:00']],
  },
  {
    key: 'backpack-trial', kind: 'RETAIL', by: 'yutong', supplier: 'heyu', placedAt: [90, '16:45'], address: 'toronto', carrier: 'DHL Express', tracking: 'DEMO-4471-0233',
    items: [{ product: 'black-minimal-backpack', variant: 0, quantity: 2 }], stages: [[90, '16:47'], [89, '01:50'], [89, '08:10'], [80, '18:20']],
  },
  {
    key: 'backpacks', kind: 'WHOLESALE', by: 'daniel', supplier: 'heyu', placedAt: [68, '15:12'], address: 'toronto', carrier: 'Sea freight, Nansha to Toronto', tracking: 'DEMO-SEA-2207',
    items: [{ product: 'black-minimal-backpack', variant: 0, quantity: 200 }],
    stages: [[68, '15:20'], [66, '01:30'], [64, '08:00'], [26, '16:30']],
  },
  {
    key: 'trucker-caps', kind: 'WHOLESALE', by: 'yutong', supplier: 'yutang', placedAt: [8, '16:00'], address: 'toronto', carrier: 'UPS', tracking: 'DEMO-1Z-60418',
    items: [{ product: 'white-black-trucker-cap', variant: 0, quantity: 300 }],
    stages: [[8, '16:04'], [6, '03:00'], [4, '09:10']],
  },
  {
    key: 'shoppers', kind: 'WHOLESALE', by: 'daniel', supplier: 'heyu', placedAt: [12, '15:25'], address: 'toronto',
    items: [{ product: 'kraft-brown-shopper-tote', variant: 0, quantity: 2000 }], stages: [[12, '15:31'], [10, '01:45']],
  },
  {
    key: 'polos', kind: 'RETAIL', by: 'yutong', supplier: 'hengzhi', placedAt: [33, '19:20'], address: 'toronto', carrier: 'FedEx', tracking: 'DEMO-7710-9034',
    items: [{ product: 'white-polo-shirt', variant: 1, quantity: 3 }], stages: [[33, '19:22'], [32, '02:15'], [31, '07:40'], [22, '18:05']],
  },
  {
    key: 'overshirt', kind: 'RETAIL', by: 'daniel', supplier: 'ribalonga', placedAt: [45, '13:40'], address: 'toronto', carrier: 'DHL Express', tracking: 'DEMO-4471-6602',
    items: [{ product: 'red-plaid-overshirt', variant: 2, quantity: 1 }, { product: 'oxford-dress-shirts-trio', variant: 7, quantity: 2 }], stages: [[45, '13:42'], [44, '09:30'], [43, '15:00'], [37, '17:20']],
  },
  {
    key: 'boots', kind: 'RETAIL', by: 'daniel', supplier: 'cerropardo', placedAt: [60, '18:30'], address: 'toronto', carrier: 'FedEx', tracking: 'DEMO-7710-1187',
    items: [{ product: 'dark-brown-lace-up-boots', variant: 4, quantity: 1 }], stages: [[60, '18:33'], [58, '16:00'], [57, '20:00'], [49, '19:10']],
  },
  {
    key: 'crossbody-sample', kind: 'SAMPLE', by: 'yutong', supplier: 'heyu', placedAt: [3, '15:40'], address: 'toronto',
    items: [{ product: 'beige-barrel-shoulder-bag', variant: 1, quantity: 1 }], stages: [[3, '15:44'], [2, '02:30']],
  },
  {
    key: 'suede-loafers', kind: 'RETAIL', by: 'yutong', supplier: 'xuanyu', placedAt: [21, '20:10'], address: 'toronto',
    items: [{ product: 'tan-suede-bit-loafers', variant: 3, quantity: 1 }], stages: [], cancelled: { at: [20, '14:15'], reason: '尺码选错了，重新下单', reasonTr: 'Wrong size, ordering again' },
  },
];

export const REVIEWS: ReviewSeed[] = [
  {
    order: 'loafers', product: 'brown-leather-penny-loafers', by: 'nora', at: [39, '21:00'], rating: 5,
    body: 'I bought one pair to check the quality before talking about wholesale. The leather is smooth, the burnishing is even, and they fit true to size. I wore them around a trade show and my feet were fine.',
    tr: '谈批发之前先买了一双看质量。皮面光滑，擦色均匀，尺码标准。穿着逛展会，脚也不累。',
  },
  {
    order: 'crossbody', product: 'black-camera-crossbody', by: 'nora', at: [7, '18:15'], rating: 4,
    body: 'Neat stitching and the zips feel solid. It holds my phone, a small wallet and a compact camera. I took one star off because the buckle is a warmer pink than it looks in the photo.',
    tr: '车线整齐，拉链手感扎实。手机、小钱包和卡片机都能装下。扣一星是因为调节扣实物比图片更偏粉。',
  },
  {
    order: 'duffels', product: 'tan-canvas-duffel', by: 'daniel', at: [52, '15:30'], rating: 5,
    body: 'We ordered 60 for our store in Toronto and sold 41 in the first two weeks. The web strap runs all the way round, which customers notice. Two bags had a loose thread, nothing more.',
    tr: '我们多伦多的店订了60个，头两周就卖掉41个。织带绕包身一整圈，顾客都会注意到。有两个包有线头，别的没问题。',
  },
  {
    order: 'duffel-trial', product: 'tan-canvas-duffel', by: 'yutong', at: [91, '16:20'], rating: 4,
    body: '先买了2个试样。布料厚实，做工扎实。外箱有一处压痕，好在里面的包没事，建议外箱再加厚一点。',
    tr: 'Bought 2 to try first. The fabric is sturdy and the bags are well made. The outer carton had a dent, though the bags inside were fine. I suggest a thicker carton.',
  },
  {
    order: 'backpacks', product: 'black-minimal-backpack', by: 'daniel', at: [23, '14:50'], rating: 5,
    body: 'I checked all 200 bags and found one with a loose thread. Heyu told us early that sea freight would be slow, so there were no surprises.',
    tr: '200个包我逐个检查过，只有一个有线头。禾屿提前告诉我们海运会比较慢，所以没有意外。',
  },
  {
    order: 'backpack-trial', product: 'black-minimal-backpack', by: 'yutong', at: [77, '17:05'], rating: 4,
    body: '哑光面料很耐脏，拉链顺滑。刚拆开有一点味道，通风两天就散了。性价比不错，准备给门店批量订。',
    tr: 'The matte fabric hides dirt well and the zips run smoothly. There was a slight smell when I opened the parcel, but it was gone after two days of airing. Good value, and we plan to order in bulk for the shop.',
  },
  {
    order: 'polos', product: 'white-polo-shirt', by: 'yutong', at: [19, '20:00'], rating: 4,
    body: '买来给店员当工服试穿。版型正，洗了三次领子没有变形。白色略透，里面建议穿浅色背心。',
    tr: 'Bought these to try as staff uniforms. The cut is good and the collar kept its shape after three washes. The white is slightly see-through, so wear a light vest underneath.',
  },
  {
    order: 'overshirt', product: 'red-plaid-overshirt', by: 'daniel', at: [34, '18:40'], rating: 5,
    body: 'The checks line up across the pockets and down the front, which you rarely see at this price. With a sweater underneath it is warm enough for a cold day in Toronto.',
    tr: '口袋和门襟的格子都对得上，这个价位很少见。里面套件毛衣，多伦多的冷天也够暖和。',
  },
  {
    order: 'overshirt', product: 'oxford-dress-shirts-trio', by: 'daniel', at: [34, '18:46'], rating: 4,
    body: 'Good collar, clean finish inside. The sleeves run about 1 cm long for me, so check the size table first.',
    tr: '领型好，内侧做工干净。袖子对我来说长了约1厘米，建议先看尺码表。',
  },
  {
    order: 'boots', product: 'dark-brown-lace-up-boots', by: 'daniel', at: [44, '21:10'], rating: 4,
    body: 'Stiff for the first week, then very comfortable. The cap toe stitching is even on both boots. Shipping from León took 8 days.',
    tr: '第一周有点硬，之后非常舒服。两只靴子的鞋头车线都很匀。从莱昂发货，8天到的。',
  },
];
