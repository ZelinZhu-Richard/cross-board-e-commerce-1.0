import type { OrgSeed, PersonSeed } from './types.js';

/** Every company here is invented. License numbers start with DEMO so nobody mistakes them for real registrations. */
export const ORGS: OrgSeed[] = [
  { key: 'fernhollow', type: 'BUYER', slug: 'fernhollow-goods', names: { en: 'Fernhollow Goods', zh: 'Fernhollow Goods' }, country: 'US', city: 'Portland, Oregon' },
  { key: 'larkmoor', type: 'BUYER', slug: 'larkmoor-outfitters', names: { en: 'Larkmoor Outfitters', zh: 'Larkmoor Outfitters' }, country: 'CA', city: 'Toronto' },
  {
    key: 'heyu', type: 'SUPPLIER', slug: 'heyu-handbags', names: { en: 'Heyu Handbags', zh: '广州禾屿手袋有限公司' }, country: 'CN', city: 'Guangzhou',
    supplier: {
      status: 'VERIFIED',
      tagline: { en: 'Canvas totes, backpacks and small bags, printed and sewn in Baiyun', zh: '白云区手袋厂，专做帆布袋、双肩包和小包，印花车缝一条龙' },
      about: {
        en: 'We are a bag factory in Baiyun district, Guangzhou, with 86 people in cutting, printing and sewing. Canvas totes and light backpacks make up most of our work. We print one to six spot colours in house, and embroidery goes to a partner workshop nearby. New customers usually start with a stock sample, then a custom sample, then a first order of 300 to 1,500 pieces. The workshop pictures on this page are stock photos for illustration, not our own floor.',
        zh: '我们是广州白云区的手袋厂，裁床、印花、车缝共86人，主做帆布袋和轻便双肩包。丝印在厂内完成，可做1到6个专色；绣花由附近的合作车间加工。新客户一般先拿现货样看做工，再打定制样，首单300到1500个。本页的车间图片是示意图，不是我们厂的实拍。',
      },
      shipping: { en: 'Samples leave within 3 working days by courier. Bulk orders ship FOB Nansha by default. We can also hand over to your forwarder in Guangzhou or Shenzhen.', zh: '样品3个工作日内发快递。大货默认南沙港FOB，也可以送到您在广州或深圳的指定货代仓库。' },
      returns: { en: 'Tell us within 14 days of delivery and send photos. We remake or refund pieces with sewing or print faults. Custom printed goods cannot be returned for a change of mind.', zh: '收货后14天内反馈并附照片，车缝或印花有问题的，我们补货或退款。定制印花产品不接受无理由退货。' },
      founded: 2011, employees: 86, monthlyCapacity: 90_000, capacityUnit: 'pcs', lead: [15, 35], minOrder: 200,
      capabilities: ['OEM', 'ODM', 'SAMPLES', 'LOGO', 'PACKAGING'], certifications: ['BSCI', 'OEKO-TEX Standard 100 (canvas)'], markets: ['US', 'CA', 'GB', 'DE', 'AU'], accent: '#2F4A3A',
      banner: 'natural-fabric-rolls', gallery: ['thread-spools-industrial-machine', 'sewing-pinstripe-fabric', 'natural-fabric-rolls'], featured: ['white-cotton-tote', 'charcoal-woven-backpack', 'black-camera-crossbody', 'beige-barrel-shoulder-bag'],
    },
  },
  {
    key: 'tuoyuan', type: 'SUPPLIER', slug: 'tuoyuan-luggage', names: { en: 'Tuoyuan Luggage', zh: '保定白沟拓垣箱包有限公司' }, country: 'CN', city: 'Baigou, Baoding',
    supplier: {
      status: 'VERIFIED',
      tagline: { en: 'Travel duffels and leather bags in small batches', zh: '旅行袋、皮包，小批量也接' },
      about: {
        en: 'We work out of Baigou in Hebei, where zips, webbing, lining and hardware are all sold within a few streets of each other. That is why we can quote quickly and accept 50 pieces per style. Our 42 people make travel duffels, leather backpacks and briefcases. If a colour of leather is not in stock we will say so and give you the dyeing time. The workshop pictures on this page are stock photos for illustration, not our own floor.',
        zh: '我们在河北白沟，拉链、织带、里布、五金都在附近几条街，配料快，所以报价快，单款50个就能做。工厂42人，主做旅行袋、真皮双肩包和公文包。皮料颜色没有现货的，我们会直接说明，并告知染色时间。本页的车间图片是示意图，不是我们厂的实拍。',
      },
      shipping: { en: 'Stock items leave Baigou within 48 hours. Bulk orders go by truck to Tianjin port, FOB Tianjin.', zh: '现货48小时内从白沟发出。大货走汽运到天津港，按天津FOB报价。' },
      returns: { en: 'Unused stock items can come back within 7 days. For made-to-order goods we repair or replace faulty pieces reported within 30 days.', zh: '现货未使用可在7天内退回。订做产品如有质量问题，30天内反馈，我们负责返修或换货。' },
      founded: 2014, employees: 42, monthlyCapacity: 18_000, capacityUnit: 'pcs', lead: [10, 30], minOrder: 50,
      capabilities: ['OEM', 'SAMPLES', 'LOGO', 'SMALL_BATCH'], certifications: [], markets: ['CA', 'RU', 'KR', 'PL'], accent: '#5A3423',
      banner: 'dark-brown-leather-duffel', gallery: ['leather-pattern-tracing', 'hands-at-sewing-machine', 'rainbow-folded-fabrics'], featured: ['tan-canvas-duffel', 'dark-brown-leather-duffel', 'dark-brown-leather-satchel', 'cognac-multi-pocket-crossbody'],
    },
  },
  {
    key: 'yutang', type: 'SUPPLIER', slug: 'yutang-headwear', names: { en: 'Yutang Headwear', zh: '青岛屿棠帽业有限公司' }, country: 'CN', city: 'Qingdao',
    supplier: {
      status: 'VERIFIED',
      tagline: { en: 'Blank and embroidered caps, knit beanies and straw hats', zh: '光板帽、绣花帽、针织帽、草帽，一家配齐' },
      about: {
        en: 'We make caps, knit hats and straw hats in Jiaozhou, Qingdao. There are 120 of us, with 14 embroidery machines of 12 to 20 heads each. We keep blank caps in stock in the common colours, so an order with your embroidery can start the day the artwork is approved. Tell us your head size range and we will grade the pattern to fit. The workshop pictures on this page are stock photos for illustration, not our own floor.',
        zh: '工厂在青岛胶州，做运动帽、针织帽和草帽，员工120人，绣花机14台，每台12到20头。常用颜色的光板帽长期备货，绣花稿确认当天就能上机。告诉我们目标客户的头围范围，我们按尺码放版。本页的车间图片是示意图，不是我们厂的实拍。',
      },
      shipping: { en: 'Blank caps ship within 2 working days. Embroidered orders ship FOB Qingdao, packed 144 pieces to a carton unless you ask for less.', zh: '光板帽2个工作日内发货。绣花订单按青岛FOB，默认每箱144顶，可按要求减少。' },
      returns: { en: 'We replace caps with crooked embroidery, broken stitches or wrong sizes when you report them within 21 days.', zh: '绣花歪斜、断线、尺码不符的，21天内反馈，我们补发。' },
      founded: 2008, employees: 120, monthlyCapacity: 260_000, capacityUnit: 'pcs', lead: [7, 30], minOrder: 100,
      capabilities: ['OEM', 'ODM', 'SAMPLES', 'LOGO', 'PACKAGING', 'SMALL_BATCH'], certifications: ['BSCI', 'ISO 9001'], markets: ['US', 'GB', 'JP', 'AU', 'BR'], accent: '#1F3F66',
      banner: 'blue-white-fabric-stacks', gallery: ['thread-spools-industrial-machine', 'yarn-spools-textile-mill', 'blue-white-fabric-stacks'], featured: ['white-black-trucker-cap', 'mustard-yellow-baseball-cap', 'yellow-cable-knit-pom-beanie', 'brown-crochet-straw-sun-hat'],
    },
  },
  {
    key: 'hengzhi', type: 'SUPPLIER', slug: 'hengzhi-garment', names: { en: 'Hengzhi Garment', zh: '东莞衡织制衣有限公司' }, country: 'CN', city: 'Dongguan',
    supplier: {
      status: 'VERIFIED',
      tagline: { en: 'Knit tees, polos and linen-look summer shirts', zh: '针织T恤、Polo衫和亚麻风夏装，面辅料一站配齐' },
      about: {
        en: 'We are a garment factory in Humen, Dongguan. One floor sews knits, the other sews woven shirts, 150 people in total. Fabric is washed before cutting, and we send you the shrinkage figures with every pre-production sample. Our own design team adds about 20 new linen-look styles each spring, and all of them can carry your label. The workshop pictures on this page are stock photos for illustration, not our own floor.',
        zh: '工厂在东莞虎门，一层车间做针织，另一层做梭织，共150人。面料开裁前先做缩水，每件产前样都附缩水数据。设计组每年春季推出约20款亚麻风新款，都可以换成客户的主唛。本页的车间图片是示意图，不是我们厂的实拍。',
      },
      shipping: { en: 'Samples leave in 5 to 7 days. Bulk orders ship FOB Shenzhen or by air for urgent refills.', zh: '样衣5到7天寄出。大货深圳FOB，急单补货可走空运。' },
      returns: { en: 'We accept claims within 30 days for wrong measurements beyond the agreed tolerance, colour difference or sewing faults.', zh: '尺寸超出约定公差、色差或车缝问题，30天内可申请处理。' },
      founded: 2009, employees: 150, monthlyCapacity: 120_000, capacityUnit: 'pcs', lead: [12, 35], minOrder: 100,
      capabilities: ['OEM', 'ODM', 'SAMPLES', 'LOGO', 'PACKAGING'], certifications: ['BSCI', 'OEKO-TEX Standard 100'], markets: ['US', 'FR', 'DE', 'JP'], accent: '#4A5B70',
      banner: 'rainbow-folded-fabrics', gallery: ['sewing-pinstripe-fabric', 'textile-finishing-line', 'rainbow-folded-fabrics'], featured: ['off-white-linen-henley', 'white-crewneck-tee', 'blue-grey-linen-button-shirt', 'white-polo-shirt'],
    },
  },
  {
    key: 'ribalonga', type: 'SUPPLIER', slug: 'camisaria-ribalonga', names: { en: 'Camisaria Ribalonga', zh: '里巴隆加衬衫工坊' }, country: 'PT', city: 'Porto',
    supplier: {
      status: 'PENDING',
      tagline: { en: 'Woven shirts and overshirts, cut and sewn near Porto', zh: '葡萄牙波尔图衬衫工坊，专做梭织衬衫与衬衫外套' },
      about: {
        en: 'A family shirt workshop outside Porto. Thirty-one people cut and sew woven shirts, polos and overshirts, mostly for small European labels. We buy fabric from mills in the north of Portugal, and we are happy to work from cloth you send us. Orders start at 60 pieces per colour. The workshop pictures on this page are stock photos for illustration, not our own floor.',
        zh: '我们是波尔图近郊的家族衬衫工坊，31人，主要为欧洲小众品牌做梭织衬衫、Polo衫和衬衫外套。面料多来自葡萄牙北部的织厂，也接受客户来料加工。每色60件起订。本页的车间图片是示意图，不是我们工坊的实拍。',
      },
      shipping: { en: 'Road freight inside the EU takes 3 to 6 days. Outside the EU we ship DAP by air courier.', zh: '欧盟境内陆运3到6天。欧盟以外走航空快递，按DAP报价。' },
      returns: { en: 'Faulty shirts are repaired or replaced when reported within 30 days. Stock shirts can be exchanged for another size within 14 days.', zh: '有瑕疵的衬衫30天内反馈，负责修补或更换。现货可在14天内换尺码。' },
      founded: 1994, employees: 31, monthlyCapacity: 6_500, capacityUnit: 'pcs', lead: [20, 45], minOrder: 60,
      capabilities: ['OEM', 'SAMPLES', 'LOGO', 'SMALL_BATCH'], certifications: ['GOTS (organic cotton styles)'], markets: ['FR', 'DE', 'NL', 'US'], accent: '#7A2F2B',
      banner: 'oxford-dress-shirts-trio', gallery: ['hands-at-sewing-machine', 'natural-fabric-rolls'], featured: ['oxford-dress-shirts-trio', 'red-plaid-overshirt', 'olive-corduroy-polo'],
    },
  },
  {
    key: 'libu', type: 'SUPPLIER', slug: 'libu-footwear', names: { en: 'Libu Footwear', zh: '晋江砺步鞋业有限公司' }, country: 'CN', city: 'Jinjiang',
    supplier: {
      status: 'VERIFIED',
      tagline: { en: 'Sneakers and sandals with in-house soles', zh: '休闲运动鞋、凉鞋，自有大底模具' },
      about: {
        en: 'We make casual sneakers and sandals in Jinjiang, Fujian. With 210 people and two assembly lines we can finish about 80,000 pairs a month. Using one of our existing soles saves you the mould cost and roughly three weeks. If you need your own sole, we open the mould and keep it only for you. The workshop pictures on this page are stock photos for illustration, not our own floor.',
        zh: '工厂在福建晋江，专做休闲运动鞋和凉鞋，210人，两条成型线，月产约8万双。用我们现有大底，可以省下模具费和大约三周时间。需要专属大底的，我们开模后只供您使用。本页的车间图片是示意图，不是我们厂的实拍。',
      },
      shipping: { en: 'Bulk orders ship FOB Xiamen, 12 pairs to a carton. Stock pairs leave within 3 working days.', zh: '大货厦门FOB，每箱12双。现货3个工作日内发出。' },
      returns: { en: 'Sole separation or sewing faults reported within 60 days of delivery are replaced in your next shipment or refunded.', zh: '收货60天内出现开胶、断线，随下批货补发或直接退款。' },
      founded: 2006, employees: 210, monthlyCapacity: 80_000, capacityUnit: 'pairs', lead: [25, 45], minOrder: 300,
      capabilities: ['OEM', 'ODM', 'SAMPLES', 'LOGO', 'PACKAGING'], certifications: ['BSCI', 'ISO 9001'], markets: ['US', 'ES', 'BR', 'ZA'], accent: '#22505B',
      banner: 'multicolour-chunky-sneakers', gallery: ['yarn-spools-textile-mill', 'thread-spools-industrial-machine'], featured: ['multicolour-chunky-sneakers', 'taupe-white-low-sneakers', 'white-chunky-sneakers'],
    },
  },
  {
    key: 'xuanyu', type: 'SUPPLIER', slug: 'xuanyu-shoes', names: { en: 'Xuanyu Shoes', zh: '温州楦语鞋业有限公司' }, country: 'CN', city: 'Wenzhou',
    supplier: {
      status: 'VERIFIED',
      tagline: { en: 'Leather loafers, derbies and dress boots', zh: '乐福鞋、德比鞋、正装靴，楦型齐全' },
      about: {
        en: 'We are a leather shoe factory in Lucheng, Wenzhou, with 95 people. We keep lasts for EU 36 to 45 in regular and wide fits, so most new styles need no new last. Uppers are full-grain leather or suede, and we can switch to microfibre if you want a vegan line. Minimum is 120 pairs per style and you can mix sizes freely. The workshop pictures on this page are stock photos for illustration, not our own floor.',
        zh: '我们是温州鹿城的皮鞋厂，95人。鞋楦备有欧码36到45，标准和加宽脚型都有，大多数新款不用另开楦。鞋面用头层牛皮或反绒皮，需要素食款可改用超纤。每款120双起订，尺码自由配。本页的车间图片是示意图，不是我们厂的实拍。',
      },
      shipping: { en: 'Bulk orders ship FOB Ningbo. Each pair comes in its own box with tissue paper and a dust bag on request.', zh: '大货宁波FOB。每双配鞋盒和拷贝纸，防尘袋可选配。' },
      returns: { en: 'Unworn stock pairs can be exchanged for another size within 15 days. Production faults are covered for 90 days.', zh: '现货未穿着可在15天内换码。工艺问题保修90天。' },
      founded: 2003, employees: 95, monthlyCapacity: 22_000, capacityUnit: 'pairs', lead: [20, 40], minOrder: 120,
      capabilities: ['OEM', 'ODM', 'SAMPLES', 'LOGO', 'PACKAGING', 'SMALL_BATCH'], certifications: ['ISO 9001'], markets: ['US', 'IT', 'DE', 'KR'], accent: '#6B4226',
      banner: 'brown-leather-penny-loafers', gallery: ['leather-pattern-tracing', 'sewing-pinstripe-fabric'], featured: ['brown-leather-penny-loafers', 'teal-wingtip-brogues', 'tan-suede-bit-loafers', 'brown-leather-derby-shoes'],
    },
  },
  {
    key: 'cerropardo', type: 'SUPPLIER', slug: 'calzado-cerro-pardo', names: { en: 'Calzado Cerro Pardo', zh: '塞罗帕多鞋坊' }, country: 'MX', city: 'León, Guanajuato',
    supplier: {
      status: 'UNVERIFIED',
      tagline: { en: 'Leather boots and sandals, made in León', zh: '墨西哥莱昂皮靴与皮凉鞋' },
      about: {
        en: 'We are a boot and sandal workshop in León, Guanajuato, with 38 people. Leather comes from tanneries in the same city. Our boots are welted or cemented, your choice, and both can be resoled or repaired by a local cobbler. For buyers in the United States and Canada, trucks usually reach the border in two days. The workshop pictures on this page are stock photos for illustration, not our own floor.',
        zh: '我们是墨西哥瓜纳华托州莱昂市的靴子与凉鞋工坊，38人，皮料来自本市的制革厂。靴底可选沿条工艺或冷粘工艺，两种都方便日后换底、维修。面向美国和加拿大客户，货车一般两天到达边境。本页的车间图片是示意图，不是我们工坊的实拍。',
      },
      shipping: { en: 'We quote FOB Manzanillo by sea or DAP by truck to the United States.', zh: '海运按曼萨尼约FOB报价，发美国可走陆运，按DAP报价。' },
      returns: { en: 'Send photos within 30 days if a pair has a fault. We repair it or make a new one.', zh: '如有质量问题，30天内发照片给我们，负责维修或重做。' },
      founded: 1998, employees: 38, monthlyCapacity: 5_000, capacityUnit: 'pairs', lead: [25, 45], minOrder: 80,
      capabilities: ['OEM', 'SAMPLES', 'LOGO', 'SMALL_BATCH'], certifications: [], markets: ['US', 'CA', 'MX'], accent: '#7B4A1E',
      banner: 'brown-chelsea-boots', gallery: ['leather-pattern-tracing', 'hands-at-sewing-machine'], featured: ['dark-brown-lace-up-boots', 'brown-chelsea-boots', 'black-brown-toe-post-sandals'],
    },
  },
];

/** Emails of the three one-click accounts are fixed in auth.service.ts; seed.ts checks that they match. */
export const PEOPLE: PersonSeed[] = [
  { key: 'nora', email: 'buyer@demo.zelo.test', name: 'Nora Whitfield', locale: 'en', org: 'fernhollow', role: 'OWNER' },
  { key: 'jamie', email: 'supplier@demo.zelo.test', name: '陈嘉敏 Jamie Chen', locale: 'zh', org: 'heyu', role: 'OWNER' },
  { key: 'admin', email: 'admin@demo.zelo.test', name: 'Demo admin', locale: 'en', org: null, role: 'OWNER' },
  { key: 'leo', email: 'leo.huang@demo.zelo.test', name: '黄立豪 Leo Huang', locale: 'zh', org: 'heyu', role: 'AGENT' },
  { key: 'daniel', email: 'daniel.okafor@demo.zelo.test', name: 'Daniel Okafor', locale: 'en', org: 'larkmoor', role: 'OWNER' },
  // Reads Chinese, so Larkmoor can leave reviews in both languages.
  { key: 'yutong', email: 'yutong.lin@demo.zelo.test', name: '林雨彤', locale: 'zh', org: 'larkmoor', role: 'AGENT' },
  { key: 'guodong', email: 'guodong.zhao@demo.zelo.test', name: '赵国栋', locale: 'zh', org: 'tuoyuan', role: 'OWNER' },
  { key: 'xiaolin', email: 'xiaolin.sun@demo.zelo.test', name: '孙晓琳', locale: 'zh', org: 'yutang', role: 'OWNER' },
  { key: 'weiqiang', email: 'weiqiang.he@demo.zelo.test', name: '何伟强', locale: 'zh', org: 'hengzhi', role: 'OWNER' },
  { key: 'ines', email: 'ines.carvalho@demo.zelo.test', name: 'Inês Carvalho', locale: 'en', org: 'ribalonga', role: 'OWNER' },
  { key: 'zhipeng', email: 'zhipeng.cai@demo.zelo.test', name: '蔡志鹏', locale: 'zh', org: 'libu', role: 'OWNER' },
  { key: 'limin', email: 'limin.jin@demo.zelo.test', name: '金丽敏', locale: 'zh', org: 'xuanyu', role: 'OWNER' },
  { key: 'rodrigo', email: 'rodrigo.salcedo@demo.zelo.test', name: 'Rodrigo Salcedo', locale: 'en', org: 'cerropardo', role: 'OWNER' },
];
