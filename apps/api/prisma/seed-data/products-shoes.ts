import type { ProductSeed } from './types.js';

const eu = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `EU ${from + i}`);
const brown = { en: 'Brown', zh: '棕色', hex: '#6A4128' };
const black = { en: 'Black', zh: '黑色', hex: '#1C1B1B' };

export const SHOES: ProductSeed[] = [
  {
    id: 'multicolour-chunky-sneakers', org: 'libu', category: 'sneakers', sku: 'LB-S301', currency: 'USD', retail: 5200, sample: 3200, tiers: [[300, 1680], [600, 1540], [1200, 1420], [3000, 1310]],
    lead: [30, 45], custom: true, grams: 980, shipping: 1200,
    title: { en: 'Retro chunky sneakers with colour panels and red laces', zh: '复古厚底拼色休闲鞋 红色鞋带' },
    description: {
      en: 'A retro runner shape with off-white, grey mesh, purple, mint and orange panels on a thick white sole. The red laces are part of the look, and a white pair comes in the box. Every panel can be recoloured. Send us a colour map and we return a drawing within three days.',
      zh: '复古跑鞋造型，米白、灰网布、紫、薄荷绿和橙色拼接，配加厚白底。红鞋带是这双的点睛之处，盒内另配一副白色。每块拼片都能换色，发来配色图，三天内出效果图。',
    },
    specs: [['upper', 'Mesh with synthetic panels', '网布拼合成革'], ['sole', 'Chunky EVA and rubber, 5 cm', '加厚EVA橡胶底，5厘米'], ['fit', 'True to size', '标准码'], ['packing', 'Box, spare white laces', '鞋盒，备用白鞋带']],
    tags: ['sneakers', 'chunky', 'retro', '老爹鞋', '休闲鞋'], colors: [{ en: 'Multicolour', zh: '多色拼接', hex: '#C9B8D8' }], sizes: eu(36, 44), stock: 60,
  },
  {
    id: 'taupe-white-low-sneakers', org: 'libu', category: 'sneakers', sku: 'LB-S118', currency: 'USD', retail: 4500, sample: 2800, tiers: [[300, 1450], [600, 1320], [1200, 1210], [3000, 1120]],
    lead: [25, 40], ready: true, custom: true, grams: 820, shipping: 1200,
    title: { en: 'Low-top cupsole sneakers, white and taupe with orange heel tab', zh: '低帮杯型底休闲鞋 白拼灰褐 橙色后跟' },
    description: {
      en: 'A court shape most people can wear with anything. White and taupe leather-look upper, white cupsole stitched all the way round, and an orange heel tab that you can change to your brand colour. We already own this sole mould, so there is no tooling fee. The outsole in the photo has a small maker mark, which is removed on private-label orders.',
      zh: '小白鞋鞋型，好搭配。白色拼灰褐皮感鞋面，白色杯型底整圈车线，橙色后跟片可以换成您的品牌色。大底是现成模具，不收模具费。图中大底有很小的厂标，贴牌订单会去掉。',
    },
    specs: [['upper', 'Leather-look upper, cow leather on request', '皮感鞋面，可改牛皮'], ['sole', 'Rubber cupsole, sidewall stitched', '橡胶杯型底，侧车线'], ['fit', 'True to size', '标准码'], ['packing', '12 pairs per carton', '每箱12双']],
    tags: ['sneakers', 'court', 'private label', '小白鞋', '板鞋'], colors: [{ en: 'White and taupe', zh: '白拼灰褐', hex: '#E4DDD3' }, { en: 'White and navy', zh: '白拼藏青', hex: '#2A3853' }], sizes: eu(36, 45), stock: 140,
  },
  {
    id: 'white-chunky-sneakers', org: 'libu', category: 'sneakers', sku: 'LB-S205', currency: 'USD', retail: 4800, sample: 3000, tiers: [[300, 1520], [600, 1390], [1200, 1280]],
    lead: [25, 40], ready: true, custom: true, grams: 940, shipping: 1200,
    title: { en: 'Chunky lace-up sneakers, all white', zh: '厚底系带运动鞋 全白' },
    description: {
      en: 'All white from laces to sole, with a sculpted chunky bottom that adds about 4.5 cm. The leather-look upper wipes clean with a damp cloth. Runs slightly large, so narrow feet should go down half a size. A plain white pair is also the easiest base for a printed logo.',
      zh: '从鞋带到鞋底全白，立体厚底，增高约4.5厘米。皮感鞋面，湿布一擦就干净。鞋型略偏大，脚瘦的建议小半码。全白也最适合印logo做联名款。',
    },
    specs: [['upper', 'Leather-look synthetic', '皮感合成革'], ['sole', 'Sculpted chunky sole, 4.5 cm', '立体厚底，4.5厘米'], ['fit', 'Slightly large', '略偏大']],
    tags: ['sneakers', 'chunky', 'white', '厚底鞋', '小白鞋'], colors: [{ en: 'White', zh: '白色', hex: '#F6F6F4' }], sizes: eu(36, 44), stock: 180,
  },
  {
    id: 'tan-suede-bit-loafers', org: 'xuanyu', category: 'loafers', sku: 'XY-L210', currency: 'USD', retail: 7800, sample: 5200, tiers: [[120, 2980], [300, 2720], [600, 2540]],
    lead: [22, 38], ready: true, custom: true, grams: 720, shipping: 1300,
    title: { en: 'Suede loafers with gold-toned bit, tan', zh: '反绒皮马衔扣乐福鞋 浅棕色' },
    description: {
      en: 'Soft tan suede with a gold-toned metal bit across the front and a dark perforated insole that lets the foot breathe. The heel is flexible, so they need little breaking in. Spray them before the first rain. The metal bit comes in silver or gunmetal on custom orders.',
      zh: '浅棕反绒皮，前面配金色马衔扣，深色打孔鞋垫，透气。后跟软，几乎不磨脚。第一次遇雨前先喷防水喷雾。订做时金属扣可换银色或枪色。',
    },
    specs: [['upper', 'Suede', '反绒皮'], ['lining', 'Perforated insole', '打孔鞋垫'], ['heel', '1.5 cm', '1.5厘米'], ['fit', 'True to size, regular width', '标准码，标准脚型']],
    tags: ['loafers', 'suede', 'horsebit', '乐福鞋', '反绒'], colors: [{ en: 'Tan', zh: '浅棕', hex: '#A8774A' }, black], sizes: eu(38, 45), stock: 70,
  },
  {
    id: 'brown-leather-penny-loafers', org: 'xuanyu', category: 'loafers', sku: 'XY-L201', currency: 'USD', retail: 8500, sample: 5600, tiers: [[120, 3250], [300, 2980], [600, 2780], [1200, 2620]],
    lead: [22, 38], ready: true, custom: true, grams: 860, shipping: 1300,
    title: { en: 'Burnished leather penny loafers, chestnut brown', zh: '擦色皮革便士乐福鞋 栗棕色' },
    description: {
      en: 'A penny loafer in smooth chestnut leather, darkened by hand at the toe and heel. The sole is dark and thin enough to wear with a suit. Shine varies a little from pair to pair because the burnishing is done by hand. Our most reordered style since 2019.',
      zh: '经典便士乐福，栗棕色光面皮，鞋头和后跟手工擦深。深色鞋底不厚，配西装也合适。擦色是手工做的，每双光泽会略有不同。2019年推出后一直是返单最多的一款。',
    },
    specs: [['upper', 'Smooth leather, burnished', '光面皮，手工擦色'], ['sole', 'Rubber, dark edge', '橡胶底，深色边'], ['heel', '2.5 cm', '2.5厘米'], ['fit', 'True to size, wide fit available', '标准码，可做加宽']],
    tags: ['loafers', 'penny', 'leather', '乐福鞋', '真皮'], colors: [{ en: 'Chestnut', zh: '栗棕', hex: '#7A3F22' }, black], sizes: eu(38, 45), stock: 95,
  },
  {
    id: 'dark-brown-lace-up-boots', org: 'cerropardo', category: 'boots', sku: 'CP-B07', currency: 'USD', retail: 13900, sample: 9500, tiers: [[80, 6400], [200, 5900], [400, 5500]],
    lead: [30, 45], custom: true, grams: 1450, shipping: 1800,
    title: { en: 'Cap-toe lace-up boots, dark brown leather', zh: '拼头系带短靴 深棕色皮革' },
    description: {
      en: 'An ankle boot with a stitched cap toe, silver-toned eyelets and speed hooks at the top. The low black heel makes it suitable for work as well as weekends. Tell us welted or cemented when you order: welted costs more, and lasts longer. The leather softens after about ten days of wear.',
      zh: '短筒系带靴，鞋头拼接车线，银色鞋眼，靴口配快挂钩。黑色低跟，上班、周末都能穿。下单时请说明要沿条还是冷粘工艺，沿条贵一些，也更耐穿。皮面穿十天左右会变软。',
    },
    specs: [['upper', 'Leather, stitched cap toe', '皮革，拼接鞋头'], ['sole', 'Welted or cemented', '沿条或冷粘'], ['heel', '3 cm', '3厘米'], ['fit', 'True to size', '标准码']],
    tags: ['boots', 'lace-up', 'leather', '短靴', '工装靴'], colors: [{ en: 'Dark brown', zh: '深棕', hex: '#45291C' }], sizes: eu(39, 45), stock: 36,
  },
  {
    id: 'black-zip-ankle-boot', org: 'xuanyu', category: 'boots', sku: 'XY-B330', currency: 'CNY', retail: 49900, sample: 34000, tiers: [[120, 21800], [300, 19900], [600, 18600]],
    lead: [25, 40], custom: true, grams: 980, shipping: 2000,
    title: { en: 'Ankle boot with exposed side zips and block heel, black', zh: '侧边外露拉链粗跟短靴 黑色' },
    description: {
      en: 'A smooth black ankle boot with two silver-toned zips. The zips are a design feature and they work, so the boot opens wide enough for a high instep. Low block heel. Available in leather or microfibre, and the price shown is for leather.',
      zh: '黑色光面短靴，两条银色拉链外露，既是装饰也能拉开，脚背高也好穿。低粗跟。鞋面可选真皮或超纤，标价为真皮价。',
    },
    specs: [['upper', 'Smooth leather, microfibre on request', '光面皮，可改超纤'], ['heel', 'Block heel, 4 cm', '粗跟，4厘米'], ['closure', 'Side zips', '侧拉链'], ['fit', 'True to size', '标准码']],
    tags: ['boots', 'ankle', 'zip', '短靴', '粗跟'], colors: [black], sizes: eu(36, 41), stock: 85,
  },
  {
    id: 'brown-chelsea-boots', org: 'cerropardo', category: 'boots', sku: 'CP-B02', currency: 'USD', retail: 12900, sample: 8800, tiers: [[80, 5900], [200, 5400], [400, 5050]],
    lead: [30, 45], custom: true, grams: 1180, shipping: 1800,
    title: { en: 'Burnished Chelsea boots with pull tabs, dark brown', zh: '擦色切尔西靴 提带款 深棕色' },
    description: {
      en: 'Dark brown Chelsea boots, burnished so the toe is almost black. Elastic side panels and a pull tab at the back make them quick to put on. The shaft is 13 cm, which clears most trouser hems. We cut the upper from one piece of leather where the hide allows.',
      zh: '深棕切尔西靴，鞋头擦到接近黑色。两侧松紧布，后面有提带，穿脱快。靴筒高13厘米，大多数裤脚不会卡住。皮料够大的话，鞋面用整张皮裁。',
    },
    specs: [['upper', 'Burnished leather', '擦色皮革'], ['closure', 'Elastic sides, pull tab', '两侧松紧，后提带'], ['heel', '3 cm', '3厘米'], ['fit', 'True to size', '标准码']],
    tags: ['chelsea', 'boots', 'leather', '切尔西靴', '真皮'], colors: [{ en: 'Dark brown', zh: '深棕', hex: '#3F271B' }, black], sizes: eu(39, 45), stock: 42,
  },
  {
    id: 'burgundy-platform-sandals', org: 'libu', category: 'sandals', sku: 'LB-D410', currency: 'USD', retail: 4900, sample: 3000, tiers: [[300, 1390], [600, 1260], [1200, 1160]],
    lead: [25, 40], custom: true, grams: 640, shipping: 1000,
    title: { en: 'Cross-strap platform sandals with slingback, burgundy', zh: '交叉带厚底凉鞋 后系带 酒红色' },
    description: {
      en: 'Two burgundy straps cross over the front, and a buckled slingback holds the heel. The platform looks like light wood but is a moulded sole, so it stays quiet on hard floors and weighs less. The buckle has five holes.',
      zh: '酒红色两条带交叉在脚背，后跟带配针扣，跟脚。厚底是浅木纹效果的一体成型底，不是实木，走路不响，也更轻。针扣有五个孔位可调。',
    },
    specs: [['upper', 'Leather straps', '皮带'], ['sole', 'Wood-look moulded platform, 4 cm', '仿木纹成型厚底，4厘米'], ['closure', 'Buckled slingback', '后带针扣'], ['fit', 'True to size', '标准码']],
    tags: ['sandals', 'platform', 'summer', '凉鞋', '厚底'], colors: [{ en: 'Burgundy', zh: '酒红', hex: '#7C2433' }, { en: 'Tan', zh: '棕黄', hex: '#B37A48' }], sizes: eu(36, 41), stock: 110,
  },
  {
    id: 'black-brown-toe-post-sandals', org: 'cerropardo', category: 'sandals', sku: 'CP-S15', currency: 'USD', retail: 5800, sample: 3900, tiers: [[80, 2480], [200, 2250], [400, 2090]],
    lead: [20, 35], ready: true, grams: 420, shipping: 1400,
    title: { en: 'Flat toe-post sandals with wide instep strap, black and brown', zh: '平底夹趾凉鞋 宽脚背带 黑配棕' },
    description: {
      en: 'Flat black sandals with a toe post and a wide brown strap across the instep that keeps the foot in place. They start firm and mould to the foot within a week. Keep them out of puddles and they will last for years.',
      zh: '黑色平底夹趾凉鞋，脚背一条棕色宽带，走路跟脚。刚穿偏硬，一周左右会贴合脚型。避免泡水，能穿好几年。',
    },
    specs: [['upper', 'Leather or leather-look straps, to order', '皮带或仿皮带，按订单选配'], ['sole', 'Flat, 1 cm', '平底，1厘米'], ['fit', 'True to size', '标准码']],
    tags: ['sandals', 'flat', 'handmade', '夹趾凉鞋', '平底'], colors: [{ en: 'Black and brown', zh: '黑配棕', hex: '#2A2320' }], sizes: eu(36, 44), stock: 55,
  },
  {
    id: 'brown-leather-derby-shoes', org: 'xuanyu', category: 'dress-shoes', sku: 'XY-D101', currency: 'USD', retail: 8200, sample: 5400, tiers: [[120, 3100], [300, 2850], [600, 2650]],
    lead: [22, 38], ready: true, custom: true, grams: 900, shipping: 1300,
    title: { en: 'Plain leather derby shoes with dark laces, brown', zh: '素头皮革德比鞋 深色鞋带 棕色' },
    description: {
      en: 'A plain derby in smooth brown leather, open-laced so it fits a higher instep than an oxford. Nothing to date it: no brogueing, no contrast welt. Hotels and airlines order it for uniforms, and we can put an anti-slip sole under it for them.',
      zh: '素面德比，棕色光面皮，开放式鞋襟，脚背高也比牛津鞋好穿。没有雕花，也没有撞色沿条，不过时。酒店和航空公司常订作工鞋，可以换防滑底。',
    },
    specs: [['upper', 'Smooth leather', '光面皮'], ['sole', 'Rubber, anti-slip option', '橡胶底，可选防滑'], ['heel', '2.5 cm', '2.5厘米'], ['fit', 'True to size, wide fit available', '标准码，可做加宽']],
    tags: ['derby', 'uniform', 'leather', '德比鞋', '正装'], colors: [brown, black], sizes: eu(38, 45), stock: 88,
  },
  {
    id: 'teal-wingtip-brogues', org: 'xuanyu', category: 'dress-shoes', sku: 'XY-D140', currency: 'CNY', retail: 62900, sample: 42000, tiers: [[120, 25600], [300, 23500], [600, 21900]],
    lead: [25, 42], custom: true, grams: 880, shipping: 2000,
    title: { en: 'Wingtip brogues with brown laces, teal green', zh: '翼尖雕花布洛克鞋 棕色鞋带 蓝绿色' },
    description: {
      en: 'Full wingtip brogues in a teal green that looks nearly blue under shop lights. Punched details along every seam, brown laces and a stacked wood-look heel. A bold colour is usually a small order, so we accept 120 pairs across all sizes.',
      zh: '全翼尖布洛克，蓝绿色皮面，店里灯光下看偏蓝。每道拼缝都打雕花孔，配棕色鞋带和木纹叠层跟。亮色一般量不大，所以全尺码合计120双就能做。',
    },
    specs: [['upper', 'Leather, full brogue', '皮革，全雕花'], ['heel', 'Stacked wood-look, 3 cm', '木纹叠层跟，3厘米'], ['sole', 'Rubber', '橡胶底'], ['fit', 'True to size', '标准码']],
    tags: ['brogues', 'wingtip', 'colour', '布洛克', '雕花'], colors: [{ en: 'Teal', zh: '蓝绿', hex: '#1F6A67' }], sizes: eu(36, 42), stock: 48,
  },
];
