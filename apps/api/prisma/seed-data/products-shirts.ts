import type { ProductSeed } from './types.js';

const sizes = ['S', 'M', 'L', 'XL', 'XXL'];
const white = { en: 'White', zh: '白色', hex: '#F7F7F5' };
const navy = { en: 'Navy', zh: '藏青', hex: '#1E2B45' };

export const SHIRTS: ProductSeed[] = [
  {
    id: 'white-crewneck-tee', org: 'hengzhi', category: 't-shirts', sku: 'HZ-T001', currency: 'USD', retail: 1200, sample: 700, tiers: [[100, 390], [500, 320], [1000, 285], [5000, 248]],
    lead: [10, 20], ready: true, custom: true, grams: 190, shipping: 400,
    title: { en: 'Blank crew-neck T-shirt, white', zh: '空白圆领短袖T恤 白色' },
    description: {
      en: 'A plain white crew neck with no print and no outside label. The knit is 180 gsm, thick enough that it is not see-through and light enough for summer. The collar rib has a little elastane so it springs back after washing. We print, embroider and sew in neck labels, all under one roof.',
      zh: '纯白圆领T恤，无印花，外面不带标。180克针织布，不透，夏天穿也不闷。领口罗纹加了少量氨纶，洗后不容易松。印花、绣花、换领标都在厂里做完。',
    },
    specs: [['material', 'Cotton jersey', '棉汗布'], ['fabricWeight', '180 gsm', '180克/平方米'], ['fit', 'Regular, unisex', '常规版，男女同款'], ['care', 'Machine wash cold', '冷水机洗']],
    tags: ['t-shirt', 'blank', 'cotton', 'T恤', '光板衫'], colors: [white, { en: 'Black', zh: '黑色', hex: '#1A1A1A' }, navy], sizes, stock: 1500,
  },
  {
    id: 'heather-blue-tee', org: 'hengzhi', category: 't-shirts', sku: 'HZ-T018', currency: 'USD', retail: 1500, sample: 900, tiers: [[100, 520], [500, 440], [1000, 395]],
    lead: [12, 25], custom: true, grams: 165, shipping: 400,
    title: { en: 'Heathered crew-neck T-shirt with rolled sleeves, light blue', zh: '麻色竹节感圆领T恤 卷边袖 浅蓝' },
    description: {
      en: 'A light blue heathered tee with an uneven, slub-like surface that makes every piece look slightly worn in. The short sleeves are finished with a rolled cuff. The sample in the photo carries a small neck tag. Your order ships with your own label or none at all.',
      zh: '浅蓝麻色T恤，布面有竹节般的粗细变化，像穿过几次一样自然。短袖做卷边。图中样衣带有小领标，大货可换成您的领标，或者不带标。',
    },
    specs: [['material', 'Heathered cotton-blend jersey', '麻色棉混纺汗布'], ['fabricWeight', '160 gsm', '160克/平方米'], ['fit', 'Relaxed', '宽松版'], ['care', 'Machine wash cold, inside out', '翻面冷水机洗']],
    tags: ['t-shirt', 'heather', 'slub', '竹节', 'T恤'], colors: [{ en: 'Heather blue', zh: '麻浅蓝', hex: '#A9BCD0' }, { en: 'Heather sand', zh: '麻沙色', hex: '#D3C6B0' }], sizes, stock: 620,
  },
  {
    id: 'white-polo-shirt', org: 'hengzhi', category: 'polo-shirts', sku: 'HZ-P040', currency: 'USD', retail: 1900, sample: 1100, tiers: [[100, 680], [500, 580], [1000, 520], [3000, 475]],
    lead: [12, 25], ready: true, custom: true, grams: 230, shipping: 400,
    title: { en: 'Short-sleeve polo with two-button placket, white', zh: '两粒扣短袖Polo衫 白色' },
    description: {
      en: 'A clean white polo for hotels, golf days and staff uniforms. Ribbed collar, two-button placket, no logo. The knit has an open texture, so it dries fast after industrial washing. Left-chest embroidery up to 9 x 9 cm is included from 500 pieces.',
      zh: '干净的白色Polo衫，酒店、高尔夫活动、员工工服都适用。罗纹领，两粒扣门襟，无logo。布面有透气孔感，洗涤厂水洗后干得快。500件以上免费做左胸绣花，范围9 x 9厘米以内。',
    },
    specs: [['material', 'Cotton-blend pique', '棉混纺珠地布'], ['fabricWeight', '210 gsm', '210克/平方米'], ['collar', 'Ribbed, two buttons', '罗纹领，两粒扣'], ['fit', 'Regular', '常规版']],
    tags: ['polo', 'uniform', 'golf', '工服', 'Polo衫'], colors: [white, navy, { en: 'Forest green', zh: '墨绿', hex: '#254536' }], sizes, stock: 880,
  },
  {
    id: 'olive-corduroy-polo', org: 'ribalonga', category: 'polo-shirts', sku: 'RB-P12', currency: 'USD', retail: 6800, sample: 4500, tiers: [[60, 3200], [150, 2900], [300, 2650]],
    lead: [25, 40], custom: true, grams: 390, shipping: 1200,
    title: { en: 'Boxy corduroy polo with tonal buttons, olive green', zh: '宽松灯芯绒Polo衫 同色扣 橄榄绿' },
    description: {
      en: 'An oversized polo cut from fine-wale corduroy instead of knit. It is boxy through the body and works well over a long-sleeve top, which is how the photo shows it. Buttons are dyed to match the cloth. Choose your usual size for this loose fit, or one down for a closer one.',
      zh: '用细条灯芯绒代替针织布做的Polo衫，版型宽松方正，里面叠一件长袖正好，图中就是叠穿效果。纽扣与面料同色。按平时尺码就是宽松版，想合身可以小一码。',
    },
    specs: [['material', 'Fine-wale corduroy', '细条灯芯绒'], ['fit', 'Oversized, boxy', '宽松，方正版型'], ['collar', 'Soft collar, tonal buttons', '软领，同色扣'], ['care', 'Machine wash cold, inside out', '翻面冷水机洗']],
    tags: ['polo', 'corduroy', 'autumn', '灯芯绒', '秋冬'], colors: [{ en: 'Olive', zh: '橄榄绿', hex: '#59603A' }, { en: 'Tobacco', zh: '烟草棕', hex: '#7A5230' }], sizes, stock: 90,
  },
  {
    id: 'grey-linen-v-neck-shirt', org: 'hengzhi', category: 'linen-shirts', sku: 'HZ-L101', currency: 'CNY', retail: 12900, sample: 8500, tiers: [[100, 5200], [300, 4600], [1000, 4100]],
    lead: [15, 28], custom: true, grams: 185, shipping: 1000,
    title: { en: 'Loose linen-look pullover with notched V-neck, grey', zh: '亚麻感V领套头短袖 宽松版 灰色' },
    description: {
      en: 'A loose pullover shirt in grey melange with the dry touch of linen. The V-neck is notched rather than buttoned, so there is nothing to undo. It creases a little and is meant to. Popular with yoga studios and tea houses.',
      zh: '宽松套头衫，灰色混色面料，手感干爽像亚麻。V领开衩，不用扣子。会有自然褶皱，这也是它的味道。瑜伽馆、茶室订得较多。',
    },
    specs: [['material', 'Linen-look blend', '仿麻混纺'], ['fabricWeight', '165 gsm', '165克/平方米'], ['collar', 'Notched V-neck', '开衩V领'], ['fit', 'Loose', '宽松版']],
    tags: ['linen look', 'pullover', 'yoga', '亚麻风', '套头衫'], colors: [{ en: 'Grey melange', zh: '花灰', hex: '#9A9C9B' }, { en: 'Off-white', zh: '米白', hex: '#EFE9DC' }], sizes, stock: 300,
  },
  {
    id: 'off-white-linen-henley', org: 'hengzhi', category: 'linen-shirts', sku: 'HZ-L108', currency: 'USD', retail: 2200, sample: 1300, tiers: [[100, 780], [300, 690], [1000, 610], [3000, 560]],
    lead: [15, 28], ready: true, custom: true, grams: 180, shipping: 400,
    title: { en: 'Band-collar linen-look shirt with short placket, off-white', zh: '亚麻感小立领半开襟短袖 米白色' },
    description: {
      en: 'A pullover shirt with a small band collar, a short buttoned placket and side vents, in off-white linen-look cloth. It sits between a T-shirt and a shirt, so it works at the beach and at dinner. We pre-wash the fabric, which keeps shrinkage within 3%.',
      zh: '小立领，短门襟，两侧开衩，米白色亚麻感面料。介于T恤和衬衫之间，海边、晚餐都能穿。面料裁前先水洗，缩水率控制在3%以内。',
    },
    specs: [['material', 'Linen-look blend, pre-washed', '仿麻混纺，已预缩'], ['fabricWeight', '170 gsm', '170克/平方米'], ['collar', 'Band collar, short placket', '小立领，短门襟'], ['fit', 'Relaxed, side vents', '宽松版，侧开衩']],
    tags: ['linen look', 'henley', 'resort', '亚麻风', '立领'], colors: [{ en: 'Off-white', zh: '米白', hex: '#F0EADB' }, { en: 'Sage', zh: '鼠尾草绿', hex: '#99A58C' }, navy], sizes, stock: 540,
  },
  {
    id: 'blue-grey-linen-button-shirt', org: 'hengzhi', category: 'linen-shirts', sku: 'HZ-L115', currency: 'CNY', retail: 16900, sample: 11000, tiers: [[100, 7200], [300, 6500], [1000, 5900]],
    lead: [18, 30], custom: true, grams: 200, shipping: 1000,
    title: { en: 'Linen-look shirt with knotted buttons, pale blue-grey', zh: '亚麻感盘扣立领短袖衬衫 浅蓝灰' },
    description: {
      en: 'A full-front shirt with a stand collar and knotted fabric buttons, called pankou in Chinese. Each knot is tied by hand from the same cloth as the shirt. The hem is curved, so it can be worn out. Pale blue-grey melange, light enough for a humid summer.',
      zh: '立领全开襟短袖，配同布手工盘扣，一颗一颗打出来的。下摆弧形，放外面穿就好看。浅蓝灰混色面料，轻薄，南方闷热天也合适。',
    },
    specs: [['material', 'Linen-look blend', '仿麻混纺'], ['fabricWeight', '165 gsm', '165克/平方米'], ['collar', 'Stand collar, knotted buttons', '立领，盘扣'], ['fit', 'Relaxed, curved hem', '宽松版，弧形下摆']],
    tags: ['linen look', 'pankou', 'stand collar', '盘扣', '新中式'], colors: [{ en: 'Blue-grey', zh: '蓝灰', hex: '#AEBAC4' }, { en: 'Cream', zh: '奶白', hex: '#EFE6D3' }], sizes, stock: 280,
  },
  {
    id: 'navy-linen-shirt', org: 'hengzhi', category: 'linen-shirts', sku: 'HZ-L122', currency: 'CNY', retail: null, sample: 9500, tiers: [[100, 6100], [300, 5500], [1000, 4900]],
    lead: [18, 30], custom: true, grams: 190, shipping: 1000,
    title: { en: 'Collarless linen-look top with stepped hem, navy', zh: '亚麻感无领短袖 错层下摆 藏青色' },
    description: {
      en: 'A collarless top with a seam down the centre front, one button at the neck and a hem that steps down in layers. It looks simple on the hanger and more interesting when worn. Navy linen-look cloth that does not show through. Wholesale only.',
      zh: '无领短袖，前中一道拼缝，领口一粒扣，下摆做错层。挂着看简单，上身有层次。藏青色亚麻感面料，不透。此款只做批发。',
    },
    specs: [['material', 'Linen-look blend', '仿麻混纺'], ['fabricWeight', '170 gsm', '170克/平方米'], ['collar', 'Collarless, one button', '无领，一粒扣'], ['fit', 'Relaxed, layered hem', '宽松版，错层下摆']],
    tags: ['linen look', 'collarless', '无领', '亚麻风'], colors: [navy, { en: 'Rust', zh: '铁锈红', hex: '#9A4B2F' }], sizes, stock: 1200,
  },
  {
    id: 'cream-linen-collarless-shirt', org: 'hengzhi', category: 'linen-shirts', sku: 'HZ-L130', currency: 'CNY', retail: null, sample: 9800, tiers: [[100, 6400], [300, 5700], [1000, 5100]],
    lead: [18, 30], grams: 195, shipping: 1000,
    title: { en: 'Linen-look top with overlapping front and gathered hem, cream', zh: '亚麻感叠襟短袖 收褶下摆 米色' },
    description: {
      en: 'A cream top with front panels that overlap and a hem gathered into a soft bubble. The shape needs a cloth with some body, so we do not offer it in thinner fabric. Boutiques usually pair it with wide trousers. Wholesale only.',
      zh: '米色短袖，前片左右交叠，下摆收褶成微微鼓起的花苞形。这个版型需要布料有点骨感，所以不做更薄的面料。买手店多配阔腿裤一起卖。此款只做批发。',
    },
    specs: [['material', 'Linen-look blend', '仿麻混纺'], ['fabricWeight', '175 gsm', '175克/平方米'], ['collar', 'Collarless', '无领'], ['fit', 'Overlapping front, gathered hem', '叠襟，收褶下摆']],
    tags: ['linen look', 'boutique', '花苞下摆', '买手店'], colors: [{ en: 'Cream', zh: '米色', hex: '#EBDFC6' }], sizes: ['S', 'M', 'L', 'XL'], stock: 600,
  },
  {
    id: 'oxford-dress-shirts-trio', org: 'ribalonga', category: 'dress-shirts', sku: 'RB-S01', currency: 'USD', retail: 5900, sample: 3800, tiers: [[60, 2750], [150, 2480], [300, 2260], [600, 2090]],
    lead: [20, 35], ready: true, custom: true, grams: 270, shipping: 1200,
    title: { en: 'Collared dress shirt in white, light blue or lilac pink', zh: '正装长袖衬衫 白、浅蓝、淡紫粉可选' },
    description: {
      en: 'One pattern, three colours: white, light blue and lilac pink. The cloth is a fine cotton-type weave with a smooth face, and the collar has removable stays. The price is for one shirt, not a set of three. We can cut the same pattern from fabric you send us.',
      zh: '同一版型，三个颜色：白、浅蓝、淡紫粉。面料为细密棉类机织布，布面光洁，领内有可拆领撑。标价为单件价，不是三件一套。也可以用您寄来的面料开裁。',
    },
    specs: [['material', 'Fine cotton-type weave', '细密棉类机织布'], ['collar', 'Semi-spread, removable stays', '半开领，可拆领撑'], ['fit', 'Tailored', '修身版'], ['care', 'Wash at 40 °C, warm iron', '40℃水洗，中温熨烫']],
    tags: ['dress shirt', 'office', '正装', '衬衫'], colors: [white, { en: 'Light blue', zh: '浅蓝', hex: '#BFD3E8' }, { en: 'Lilac pink', zh: '淡紫粉', hex: '#DCC3D3' }], sizes, stock: 240,
  },
  {
    id: 'red-plaid-overshirt', org: 'ribalonga', category: 'overshirts', sku: 'RB-J20', currency: 'USD', retail: 8900, sample: 5800, tiers: [[60, 4300], [150, 3950], [300, 3600]],
    lead: [25, 45], custom: true, grams: 620, shipping: 1500,
    title: { en: 'Brushed plaid overshirt with flap pockets, red and black', zh: '磨毛格纹衬衫外套 翻盖胸袋 红黑格' },
    description: {
      en: 'A shirt-jacket in a brushed red, white, grey and black plaid. Two flap pockets on the chest and silver-toned snap-style buttons. It is roomy enough for a sweater underneath. We match the checks at the pockets and front, which uses more cloth but looks right.',
      zh: '衬衫式外套，红、白、灰、黑格纹磨毛面料。胸前两个翻盖口袋，银色按扣式纽扣，里面套毛衣也宽松。口袋和门襟都做对格，费布，但好看。',
    },
    specs: [['material', 'Brushed flannel-type plaid', '磨毛法兰绒质感格布'], ['fit', 'Oversized', '宽松版'], ['closure', 'Snap-style buttons', '按扣式纽扣'], ['care', 'Wash cold, line dry', '冷水洗，挂干']],
    tags: ['overshirt', 'plaid', 'winter', '格纹', '衬衫外套'], colors: [{ en: 'Red plaid', zh: '红格', hex: '#A32A2A' }], sizes, stock: 75,
  },
];
