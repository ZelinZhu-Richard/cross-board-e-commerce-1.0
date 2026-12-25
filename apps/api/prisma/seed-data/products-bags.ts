import type { ProductSeed } from './types.js';

const black = { en: 'Black', zh: '黑色', hex: '#1A1A1C' };

export const BAGS: ProductSeed[] = [
  {
    id: 'burgundy-leather-backpack', org: 'tuoyuan', category: 'backpacks', sku: 'TY-B201', currency: 'CNY', retail: 46900, sample: 32000, tiers: [[50, 25800], [200, 23200], [500, 21500]],
    lead: [15, 30], custom: true, grams: 980, shipping: 1500,
    title: { en: 'Grained leather backpack with front zip pocket, burgundy', zh: '荔枝纹皮革双肩包 前拉链袋 酒红色' },
    description: {
      en: 'A round-top backpack in grained burgundy leather. The main zip is dark, there is a zipped pocket on the front, and an elastic side pocket holds a bottle or umbrella. The front carries a small blind-embossed emblem. On orders of 50 or more we can leave it off or press your own mark instead. The straps can be let out while you wear it.',
      zh: '圆顶双肩包，酒红色荔枝纹皮。主袋用深色拉链，前面一个拉链袋，侧面松紧袋可放水杯或雨伞。前片有一个小的素压徽标，50个以上可以取消，也可以换压您的标。肩带背着也能调长短。',
    },
    specs: [['material', 'Grained leather, polyester lining', '荔枝纹皮，涤纶里布'], ['dimensions', '29 x 38 x 13 cm', '29 x 38 x 13厘米'], ['capacity', '14 L, fits a 13-inch laptop', '14升，可放13寸笔记本'], ['closure', 'Zip', '拉链']],
    tags: ['leather', 'backpack', 'laptop', '真皮', '双肩包'], colors: [{ en: 'Burgundy', zh: '酒红', hex: '#6B1F2C' }, black, { en: 'Dark brown', zh: '深棕', hex: '#4A2E20' }], stock: 64,
  },
  {
    id: 'black-minimal-backpack', org: 'heyu', category: 'backpacks', sku: 'HY-B110', currency: 'USD', retail: 3400, sample: 2200, tiers: [[200, 1320], [500, 1180], [1000, 1060], [3000, 960]],
    lead: [20, 30], ready: true, custom: true, grams: 620, shipping: 600,
    title: { en: 'Plain matte backpack with two zip compartments, black', zh: '纯色哑光双肩包 双拉链仓 黑色' },
    description: {
      en: 'A backpack with nothing on it: matte black outside, one zipped main compartment, one zipped front pocket and a loop to hang it by. The flat front panel leaves about 20 x 15 cm for a print, a rubber patch or a debossed logo. The outer fabric has a soft coated finish. Order a swatch first if the hand feel matters to you.',
      zh: '整包无装饰，哑光黑外观，一个拉链主仓，一个前拉链袋，顶部有挂耳。前片平整，留有约20 x 15厘米的印标位置，丝印、胶章、压印都可以。外料是柔软的涂层手感，对手感有要求的，建议先要一块料卡。',
    },
    specs: [['material', 'Coated fabric, swatch on request', '涂层面料，可寄料卡'], ['lining', '210D polyester', '210D涤纶'], ['dimensions', '30 x 42 x 14 cm', '30 x 42 x 14厘米'], ['closure', 'Zip', '拉链']],
    tags: ['backpack', 'blank', 'logo', '双肩包', '光板'], colors: [black, { en: 'Graphite', zh: '石墨灰', hex: '#46484C' }], stock: 420,
  },
  {
    id: 'black-flap-backpack', org: 'heyu', category: 'backpacks', sku: 'HY-B124', currency: 'USD', retail: null, sample: 2600, tiers: [[200, 1580], [500, 1420], [1000, 1290]],
    lead: [25, 35], custom: true, grams: 710, shipping: 600,
    title: { en: 'Small structured flap backpack with chain-link keeper, black', zh: '小号定型翻盖双肩包 链条扣饰 黑色' },
    description: {
      en: 'A small backpack that keeps its shape when it is empty. The front flap closes with one vertical strap that runs through a black chain-link keeper, and there is a short handle on top. The smooth surface comes in leather-look PU as standard. Genuine leather is possible from 500 pieces and is quoted separately.',
      zh: '小号定型包，空包也能立住。前翻盖用一条竖带固定，竖带穿过黑色链条扣，顶部有短提手。表面光滑，常规用仿皮PU，500个以上可改真皮，价格另报。',
    },
    specs: [['material', 'Smooth leather-look PU, genuine leather on request', '光面仿皮PU，可改真皮'], ['dimensions', '23 x 27 x 12 cm', '23 x 27 x 12厘米'], ['closure', 'Flap with strap, magnetic snap', '翻盖搭带，磁扣']],
    tags: ['backpack', 'mini', 'flap', '翻盖', '小包'], colors: [black, { en: 'Cream', zh: '奶油白', hex: '#EDE4D3' }], stock: 900,
  },
  {
    id: 'charcoal-woven-backpack', org: 'heyu', category: 'backpacks', sku: 'HY-B131', currency: 'USD', retail: 2900, sample: 1800, tiers: [[200, 1150], [500, 1020], [1000, 930], [3000, 850]],
    lead: [20, 30], ready: true, custom: true, grams: 540, shipping: 600,
    title: { en: 'Round daypack in melange woven fabric, charcoal', zh: '圆顶日用双肩包 混色织纹面料 炭灰色' },
    description: {
      en: 'An everyday daypack in charcoal melange fabric, the kind that hides scuffs and lint. A silver-toned zip runs across the front pocket and has a black puller that is easy to grab with gloves on. The rounded shape sits close to the back and suits people from about 155 cm.',
      zh: '日常通勤包，炭灰混色织纹面料，耐脏，不显毛絮。前袋是一条横向银色拉链，配黑色拉头，戴手套也好拉。圆弧包型贴背，身高155厘米左右就能背。',
    },
    specs: [['material', 'Melange woven polyester', '混色机织涤纶'], ['dimensions', '28 x 41 x 13 cm', '28 x 41 x 13厘米'], ['capacity', '15 L', '15升'], ['closure', 'Zip', '拉链']],
    tags: ['backpack', 'daypack', 'commuter', '通勤', '双肩包'], colors: [{ en: 'Charcoal', zh: '炭灰', hex: '#4B4D52' }, { en: 'Navy melange', zh: '藏青混色', hex: '#2B3648' }], stock: 380,
  },
  {
    id: 'white-cotton-tote', org: 'heyu', category: 'tote-bags', sku: 'HY-T101', currency: 'USD', retail: null, sample: 500, tiers: [[300, 165], [1000, 142], [3000, 125], [10000, 108]],
    lead: [12, 25], ready: true, custom: true, grams: 110, shipping: 300,
    title: { en: 'Blank cotton tote bag with short handles, white', zh: '空白棉布托特包 短提手 白色' },
    description: {
      en: 'A flat, unprinted tote in white cotton-type cloth with handles cut from the same fabric. It creases like cotton does, so iron it before photographing. Most customers print on it: one colour is the cheapest, and six is our limit in house. If you want something sturdier, ask about 10 oz or 12 oz canvas in the same shape.',
      zh: '白色棉布平口袋，无印花，提手用同一种布。棉布会有折痕，拍照前熨一下。多数客户买来印logo，单色最省钱，厂内最多印六色。想要更挺更厚的，同款可以做10安或12安帆布。',
    },
    specs: [['material', 'Cotton plain weave', '平纹棉布'], ['fabricWeight', '140 gsm', '140克/平方米'], ['dimensions', '36 x 40 cm', '36 x 40厘米'], ['strap', 'Handles 30 cm, same fabric', '提手30厘米，同料']],
    tags: ['tote', 'cotton', 'blank', 'canvas', '帆布袋', '棉布袋'], colors: [{ en: 'White', zh: '白色', hex: '#F7F5F0' }, { en: 'Natural', zh: '本白', hex: '#EADFC8' }], stock: 6800,
  },
  {
    id: 'kraft-brown-shopper-tote', org: 'heyu', category: 'tote-bags', sku: 'HY-T140', currency: 'USD', retail: null, sample: 400, tiers: [[500, 98], [2000, 82], [5000, 71], [10000, 64]],
    lead: [10, 20], custom: true, grams: 95, shipping: 300,
    title: { en: 'Boxy reusable shopper with bound edges, tan', zh: '方底环保购物袋 包边款 棕褐色' },
    description: {
      en: 'A box-shaped shopping bag with a wide side gusset, bound edges and khaki webbing handles. It stands up on a counter while someone packs it. This is the type of bag grocery stores and book fairs order in thousands. The plain tan panel takes a one or two colour print well.',
      zh: '方形购物袋，侧面宽折边，边口全部包边，配卡其色织带提手，放在柜台上能自己立住，装货方便。商超、书展通常几千个起订。素面棕褐色袋身，印一到两色效果很好。',
    },
    specs: [['material', 'Reusable shopper fabric, non-woven or coated, 90 gsm', '环保袋面料，无纺或覆膜可选，90克/平方米'], ['dimensions', '38 x 34 x 20 cm', '38 x 34 x 20厘米'], ['strap', 'Webbing handles, 50 cm', '织带提手，50厘米']],
    tags: ['shopper', 'reusable', 'event', '环保袋', '购物袋'], colors: [{ en: 'Tan', zh: '棕褐', hex: '#B08E63' }, { en: 'Forest green', zh: '墨绿', hex: '#2E4A3A' }], stock: 12000,
  },
  {
    id: 'tan-canvas-duffel', org: 'tuoyuan', category: 'duffel-bags', sku: 'TY-D301', currency: 'CNY', retail: 21900, sample: 14500, tiers: [[50, 10800], [200, 9600], [500, 8900], [1000, 8300]],
    lead: [12, 25], ready: true, custom: true, grams: 860, shipping: 1500,
    title: { en: 'Soft barrel duffel in canvas-type fabric, tan', zh: '圆筒软身旅行袋 帆布质感 棕褐色' },
    description: {
      en: 'A soft barrel duffel for a weekend away or the gym. Web straps in the same tan run right round the body, so the seams do not carry the weight. Hardware is silver-toned and the zip opens to the end of the bag. It folds flat when empty.',
      zh: '软身圆筒包，周末出门、健身都合适。同色织带绕包身一圈，重量不压在缝线上。五金为银色，拉链一直开到包头，装取方便。不用时可以折平收纳。',
    },
    specs: [['material', 'Canvas-type fabric, polyester lining', '帆布类面料，涤纶里布'], ['dimensions', '50 x 26 x 26 cm', '50 x 26 x 26厘米'], ['capacity', '32 L', '32升'], ['closure', 'Zip', '拉链']],
    tags: ['duffel', 'travel', 'gym', '旅行袋', '健身包'], colors: [{ en: 'Tan', zh: '棕褐', hex: '#A98458' }, { en: 'Olive', zh: '军绿', hex: '#5B5F3A' }, black], stock: 210,
  },
  {
    id: 'dark-brown-leather-duffel', org: 'tuoyuan', category: 'duffel-bags', sku: 'TY-D318', currency: 'CNY', retail: 89900, sample: 62000, tiers: [[50, 49800], [100, 46500], [300, 43200]],
    lead: [20, 35], custom: true, grams: 1650, shipping: 2500,
    title: { en: 'Long weekender duffel in pull-up leather, dark brown', zh: '长款周末旅行包 变色油皮 深棕色' },
    description: {
      en: 'A long, low weekender in dark reddish-brown leather that lightens where it bends. Tan contrast stitching, two rolled handles and metal rings on the sides for a shoulder strap. Marks and scratches are part of this kind of leather and can be rubbed down with a little wax. Each hide is different, so every bag looks slightly different.',
      zh: '长款低身旅行包，深红棕色变色油皮，弯折处颜色会变浅。棕黄色明线，两根圆提手，侧面金属环可挂肩带。这类皮会留下划痕和使用痕迹，涂一点皮蜡就能抹淡。每张皮不同，包与包之间会有自然色差。',
    },
    specs: [['material', 'Pull-up leather', '变色油皮'], ['lining', 'Cotton twill', '棉斜纹布'], ['dimensions', '54 x 25 x 24 cm', '54 x 25 x 24厘米'], ['closure', 'Zip', '拉链']],
    tags: ['leather', 'weekender', 'travel', '真皮', '旅行包'], colors: [{ en: 'Dark brown', zh: '深棕', hex: '#4B2A1D' }], stock: 38,
  },
  {
    id: 'black-camera-crossbody', org: 'heyu', category: 'crossbody-bags', sku: 'HY-C205', currency: 'USD', retail: 2600, sample: 1700, tiers: [[200, 890], [500, 790], [1000, 710], [3000, 650]],
    lead: [18, 28], ready: true, custom: true, grams: 330, shipping: 500,
    title: { en: 'Camera-style crossbody with double zips, black', zh: '相机包款斜挎包 双拉链 黑色' },
    description: {
      en: 'A compact rectangular bag for a phone, cards, keys and a small camera. The metal zips on the top and across the front are left exposed on purpose. The long strap adjusts with a rose-gold-toned buckle and can be worn across the body or on one shoulder. Smooth leather-look surface.',
      zh: '小方包，放手机、卡包、钥匙和小相机刚好。上口和前片的金属拉链特意外露，是这款的设计点。长肩带配玫瑰金色调节扣，斜挎、单肩都可以。表面为光滑皮感面料。',
    },
    specs: [['material', 'Smooth leather-look surface, genuine leather on request', '光面皮感面料，可改真皮'], ['dimensions', '21 x 14 x 7 cm', '21 x 14 x 7厘米'], ['strap', 'Adjustable, up to 125 cm', '可调节，最长125厘米'], ['closure', 'Zips on top and front', '上口、前片拉链']],
    tags: ['crossbody', 'camera bag', '斜挎包', '相机包'], colors: [black, { en: 'Taupe', zh: '灰褐', hex: '#8B7B6B' }], stock: 560,
  },
  {
    id: 'cognac-multi-pocket-crossbody', org: 'tuoyuan', category: 'crossbody-bags', sku: 'TY-C410', currency: 'CNY', retail: 32900, sample: 23000, tiers: [[50, 17600], [200, 15900], [500, 14800]],
    lead: [15, 28], custom: true, grams: 420, shipping: 1200,
    title: { en: 'Slim multi-pocket crossbody or waist bag, cognac', zh: '多口袋薄款斜挎腰包 干邑棕' },
    description: {
      en: 'A slim bag that works across the body or round the waist. The front has one large zipped pocket and one flap pocket for things you reach for often. The strap comes off with two dark metal clips. Smooth cognac leather with contrast stitching, and the colour deepens with use.',
      zh: '薄款包，斜挎、腰挂两用。前面一个大拉链袋，一个翻盖袋，常用的东西随手可取。肩带用两个深色金属钩扣连接，可拆。干邑棕光面皮配撞色线，用久颜色会变深。',
    },
    specs: [['material', 'Smooth leather', '光面皮'], ['dimensions', '24 x 16 x 4 cm', '24 x 16 x 4厘米'], ['strap', 'Detachable, up to 120 cm', '可拆卸，最长120厘米'], ['closure', 'Zip and flap', '拉链加翻盖']],
    tags: ['crossbody', 'waist bag', 'leather', '腰包', '斜挎包'], colors: [{ en: 'Cognac', zh: '干邑棕', hex: '#9A5A2C' }, black], stock: 95,
  },
  {
    id: 'beige-barrel-shoulder-bag', org: 'heyu', category: 'crossbody-bags', sku: 'HY-C222', currency: 'USD', retail: 3600, sample: 2400, tiers: [[200, 1240], [500, 1110], [1000, 1010]],
    lead: [20, 32], custom: true, grams: 360, shipping: 500,
    title: { en: 'Small barrel shoulder bag with centre seam, light beige', zh: '圆筒小号单肩包 中缝设计 浅米色' },
    description: {
      en: 'A small barrel bag in smooth light beige. One seam runs down the middle, and the strap is cut from the same material as the body. It holds a phone, a wallet and a lipstick, and not much else. Light colours pick up dye from dark denim, so we pack each one in a dust bag with a care card.',
      zh: '圆筒小包，浅米色光面，中间一道拼缝，肩带与包身同料。能放手机、钱包和口红，再多就放不下了。浅色容易被深色牛仔裤染色，出货时每个配防尘袋和保养卡。',
    },
    specs: [['material', 'Smooth leather', '光面皮'], ['dimensions', '20 x 12 x 12 cm', '20 x 12 x 12厘米'], ['strap', 'Same material, up to 118 cm', '同料肩带，最长118厘米'], ['packing', 'Dust bag and care card', '防尘袋加保养卡']],
    tags: ['shoulder bag', 'barrel', '圆筒包', '单肩包'], colors: [{ en: 'Light beige', zh: '浅米', hex: '#D9C3A3' }, { en: 'Chocolate', zh: '巧克力', hex: '#4D3226' }], stock: 240,
  },
  {
    id: 'dark-brown-leather-satchel', org: 'tuoyuan', category: 'briefcases', sku: 'TY-S505', currency: 'CNY', retail: 65900, sample: 46000, tiers: [[50, 36800], [100, 34500], [300, 31800]],
    lead: [20, 35], custom: true, grams: 1380, shipping: 2000,
    title: { en: 'Two-buckle leather satchel briefcase, dark brown', zh: '双扣皮革公文包 剑桥包款 深棕色' },
    description: {
      en: 'A structured satchel in dark brown leather with tan stitching and raw tan edges. Two straps close with silver-toned buckles, and there is a top handle plus side rings for a shoulder strap. A4 folders go in without bending. The flap carries a very faint embossed mark, which we can replace with your own on custom orders.',
      zh: '定型公文包，深棕色皮料，棕黄色明线，边口保留原色毛边。两条搭带配银色针扣，有顶提手，侧环可挂肩带。A4文件夹平放不折。翻盖上有很浅的压印标，订做时可以换成您的标。',
    },
    specs: [['material', 'Leather with raw edges', '皮革，毛边工艺'], ['dimensions', '37 x 28 x 10 cm', '37 x 28 x 10厘米'], ['closure', '2 buckles', '2个针扣'], ['strap', 'Top handle, side rings', '顶提手，侧环']],
    tags: ['satchel', 'briefcase', 'office', '公文包', '真皮'], colors: [{ en: 'Dark brown', zh: '深棕', hex: '#472B1E' }, black], stock: 52,
  },
];
