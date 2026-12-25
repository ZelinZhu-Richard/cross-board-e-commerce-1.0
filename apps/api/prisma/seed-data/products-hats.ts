import type { ProductSeed } from './types.js';

const org = 'yutang';
const currency = 'USD';
const white = { en: 'White', zh: '白色', hex: '#F5F5F2' };
const black = { en: 'Black', zh: '黑色', hex: '#1B1B1D' };
const navy = { en: 'Navy', zh: '藏青', hex: '#1D2A44' };
/** Head sizes in cm. Caps with a strap or snap cover a range. */
const caps = ['56-58 cm', '59-60 cm'];
const each = ['56 cm', '58 cm', '60 cm'];

export const HATS: ProductSeed[] = [
  {
    id: 'white-flat-brim-cap', org, category: 'baseball-caps', sku: 'YT-C010', currency, retail: 1500, sample: 800, tiers: [[100, 420], [500, 340], [1000, 295], [5000, 250]],
    lead: [7, 18], ready: true, custom: true, grams: 105, shipping: 400,
    title: { en: 'Blank structured flat-brim cap, white', zh: '光板平檐定型帽 白色' },
    description: {
      en: 'A blank structured cap with a flat brim, ready for embroidery. The front panels are stiffened, so a raised logo stays sharp. Eyelets are stitched and the top button is covered in the same cloth. The largest embroidery area on the front is 12 x 6 cm.',
      zh: '光板平檐帽，前片加硬衬，做立体绣不塌。气眼为绣线气眼，顶扣同布包扣。前片最大绣花范围12 x 6厘米，适合潮牌和活动定制。',
    },
    specs: [['material', 'Cotton-blend twill', '棉混纺斜纹布'], ['crown', 'Structured, high profile', '硬挺帽身，高帽型'], ['brim', 'Flat, 7 cm', '平檐，7厘米'], ['closure', 'Snapback', '塑料按扣']],
    tags: ['snapback', 'blank', 'embroidery', '平檐帽', '光板帽'], colors: [white, black, navy], sizes: caps, stock: 900,
  },
  {
    id: 'mustard-yellow-baseball-cap', org, category: 'baseball-caps', sku: 'YT-C024', currency, retail: 1600, sample: 800, tiers: [[100, 460], [500, 370], [1000, 320], [5000, 275]],
    lead: [7, 20], ready: true, custom: true, grams: 85, shipping: 400,
    title: { en: 'Twill baseball cap with brown back strap, mustard yellow', zh: '斜纹棒球帽 棕色后调节带 芥末黄' },
    description: {
      en: 'A soft twill cap in a golden mustard, with a curved brim and stitched eyelets. The back strap is brown, and it is the detail people notice. Leave it plain or add a small embroidery on the front or above the strap. The dye lot can shift slightly between orders, so tell us if you need to match an earlier batch.',
      zh: '软身斜纹布棒球帽，偏金的芥末黄，弯檐，绣线气眼。后面配棕色调节带，是这款的亮点。可以做素面，也可以在前片或后带上方加小绣花。不同批次颜色会略有差别，要对之前的货，请提前告诉我们。',
    },
    specs: [['material', 'Cotton twill', '棉斜纹布'], ['crown', 'Unstructured, mid profile', '软帽身，中帽型'], ['brim', 'Curved, 7 cm', '弯檐，7厘米'], ['closure', 'Brown strap', '棕色调节带']],
    tags: ['baseball cap', 'twill', '棒球帽', '弯檐'], colors: [{ en: 'Mustard', zh: '芥末黄', hex: '#D49A1E' }, { en: 'Brick', zh: '砖红', hex: '#9C4430' }, navy], sizes: caps, stock: 640,
  },
  {
    id: 'white-black-trucker-cap', org, category: 'trucker-caps', sku: 'YT-T101', currency, retail: 1300, sample: 700, tiers: [[100, 380], [500, 310], [1000, 265], [5000, 225]],
    lead: [7, 18], ready: true, custom: true, grams: 78, shipping: 400,
    title: { en: 'Foam-front trucker cap, white with black mesh and brim', zh: '海绵前片卡车帽 白色配黑网黑檐' },
    description: {
      en: 'The classic contrast trucker: white foam-type front, black mesh back, black stitched brim. Foam takes screen print and heat transfer well. For embroidery we add a backing so the stitches do not sink. It is light and airy, and it is our best seller for summer events.',
      zh: '经典撞色卡车帽，白色海绵前片，黑色网眼后身，黑色车线帽檐。海绵面适合丝印和热转印，做绣花时我们会加衬，线迹不会陷进去。轻，透气，夏季活动订得最多。',
    },
    specs: [['material', 'Foam-type front, polyester mesh', '海绵前片，涤纶网布'], ['brim', 'Curved, 7 cm', '弯檐，7厘米'], ['closure', 'Snapback', '塑料按扣'], ['print', 'Screen print, transfer, embroidery', '丝印、热转印、绣花']],
    tags: ['trucker', 'mesh', 'event', '卡车帽', '网眼帽'], colors: [{ en: 'White and black', zh: '白配黑', hex: '#F3F3F0' }, { en: 'White and navy', zh: '白配藏青', hex: '#23314F' }], sizes: caps, stock: 2400,
  },
  {
    id: 'oatmeal-linen-look-cap', org, category: 'baseball-caps', sku: 'YT-C037', currency, retail: 1900, sample: 1000, tiers: [[100, 560], [500, 460], [1000, 405]],
    lead: [10, 22], custom: true, grams: 80, shipping: 400,
    title: { en: 'Six-panel cap in linen-look weave, oatmeal', zh: '六片帽 亚麻质感平纹布 燕麦色' },
    description: {
      en: 'A six-panel cap in a plain weave with the dry, slubby look of linen. Oatmeal goes with nearly everything, which is why resort shops reorder it. The cloth is a linen-type blend, and a small tonal embroidery looks better on it than a loud one.',
      zh: '六片弯檐帽，平纹布，有亚麻那种干爽的竹节感。燕麦色百搭，度假村店铺常返单。面料为仿麻混纺，适合同色系小绣花，太花的图案反而不搭。',
    },
    specs: [['material', 'Linen-look blend, plain weave', '仿麻混纺，平纹'], ['crown', 'Six panel, light structure', '六片，轻定型'], ['brim', 'Curved, 7 cm', '弯檐，7厘米'], ['closure', 'Fabric strap with metal buckle', '同布调节带，金属扣']],
    tags: ['cap', 'linen look', 'resort', '亚麻风', '六片帽'], colors: [{ en: 'Oatmeal', zh: '燕麦', hex: '#CFC1A8' }, { en: 'Sage', zh: '鼠尾草绿', hex: '#8A957D' }], sizes: caps, stock: 310,
  },
  {
    id: 'white-mesh-trucker-cap', org, category: 'trucker-caps', sku: 'YT-T108', currency, retail: null, sample: 600, tiers: [[200, 330], [1000, 260], [3000, 230], [10000, 198]],
    lead: [7, 16], ready: true, custom: true, grams: 76, shipping: 400,
    title: { en: 'All-white blank mesh-back trucker cap', zh: '全白光板网眼卡车帽' },
    description: {
      en: 'White front, white mesh, white brim. Print shops buy this one by the carton because any artwork works on it. The front is smooth foam-type material with no centre seam, so a design can run across it without a break. 144 pieces to a carton.',
      zh: '白前片、白网、白帽檐，什么图案都压得住，印花厂整箱拿货。前片为光滑海绵面，中间没有拼缝，图案可以整幅印。每箱144顶。',
    },
    specs: [['material', 'Foam-type front, polyester mesh', '海绵前片，涤纶网布'], ['brim', 'Curved, stitched', '弯檐，车线'], ['closure', 'Snapback', '塑料按扣'], ['packing', '144 pcs per carton', '每箱144顶']],
    tags: ['trucker', 'blank', 'sublimation', '光板帽', '卡车帽'], colors: [white], sizes: caps, stock: 9600,
  },
  {
    id: 'yellow-cable-knit-pom-beanie', org, category: 'beanies', sku: 'YT-K201', currency, retail: 1700, sample: 900, tiers: [[100, 520], [300, 440], [1000, 380]],
    lead: [15, 28], custom: true, grams: 118, shipping: 400,
    title: { en: 'Chunky cable-knit beanie with yarn pom-pom, yellow', zh: '粗棒麻花针织帽 毛线球款 黄色' },
    description: {
      en: 'A thick cable-knit beanie in bright yellow with a ribbed hem and a pom-pom made from the same yarn. The pom-pom is sewn on twice, because children pull at it. We can match a Pantone colour from 300 pieces per colour and add a woven label to the rib.',
      zh: '粗针麻花帽，亮黄色，罗纹帽口，顶上是同色毛线球。小孩子爱揪球，所以我们缝了两道。单色300顶以上可按潘通色染纱，罗纹边可加织唛。',
    },
    specs: [['yarn', 'Acrylic, wool blend on request', '腈纶，可改羊毛混纺'], ['dimensions', 'Height 22 cm plus pom-pom', '帽高22厘米，不含毛球'], ['care', 'Hand wash cold', '冷水手洗']],
    tags: ['beanie', 'winter', 'pom-pom', '毛线帽', '冬帽'], colors: [{ en: 'Yellow', zh: '黄色', hex: '#F2C21A' }, { en: 'Cream', zh: '米白', hex: '#EFE6D2' }, { en: 'Forest', zh: '墨绿', hex: '#2F4A39' }], sizes: ['56-60 cm'], stock: 450,
  },
  {
    id: 'magenta-ribbed-knit-beanie', org, category: 'beanies', sku: 'YT-K215', currency, retail: 1400, sample: 800, tiers: [[100, 430], [300, 360], [1000, 310]],
    lead: [12, 25], custom: true, grams: 92, shipping: 400,
    title: { en: 'Rib-knit beanie with deep fold-up cuff, magenta', zh: '粗罗纹针织帽 宽翻边 玫红色' },
    description: {
      en: 'A chunky rib beanie with a deep cuff that folds up over the ears. The photo shows it on a hand, where it looks small, but the rib stretches to fit. We knit a smaller version for children on the same machine. The cuff is the right place for a leather patch or woven label.',
      zh: '粗罗纹帽，翻边宽，能盖住耳朵。图中托在手上显小，罗纹弹力大，戴上会撑开。同机型也能织儿童小号。翻边处适合钉皮标或织唛。',
    },
    specs: [['yarn', 'Soft acrylic', '柔软腈纶'], ['dimensions', 'Height 21 cm, cuff 8 cm', '帽高21厘米，翻边8厘米'], ['care', 'Hand wash cold', '冷水手洗']],
    tags: ['beanie', 'rib', 'winter', '针织帽', '翻边帽'], colors: [{ en: 'Magenta', zh: '玫红', hex: '#C2246F' }, { en: 'Heather grey', zh: '麻灰', hex: '#A3A5A8' }, black], sizes: ['56-60 cm'], stock: 520,
  },
  {
    id: 'butterfly-print-bucket-hat', org, category: 'bucket-hats', sku: 'YT-B301', currency, retail: 1800, sample: 1000, tiers: [[100, 540], [500, 450], [1000, 395]],
    lead: [12, 25], ready: true, custom: true, grams: 90, shipping: 400,
    title: { en: 'Bucket hat with all-over butterfly print, white', zh: '满版蝴蝶印花渔夫帽 白底' },
    description: {
      en: 'A white bucket hat scattered with orange, blue and brown butterflies. The print goes on the fabric before cutting, so it runs over the seams and lands differently on every hat. Send us your own pattern and we print from 200 pieces.',
      zh: '白底渔夫帽，橙、蓝、棕色蝴蝶满版印花。先印布再裁片，图案会跨过拼缝，每顶位置都不一样。可以来图定制，200顶起印。',
    },
    specs: [['material', 'Printed cotton-type fabric', '印花棉类面料'], ['brim', 'Soft, stitched, 6 cm', '软檐，车线，6厘米'], ['print', 'All-over digital print', '满版数码印花'], ['care', 'Hand wash, dry in shade', '手洗，阴干']],
    tags: ['bucket hat', 'print', 'festival', '渔夫帽', '印花'], colors: [{ en: 'White butterfly', zh: '白底蝴蝶', hex: '#F4EFE6' }], sizes: each, stock: 700,
  },
  {
    id: 'slate-green-bucket-hat', org, category: 'bucket-hats', sku: 'YT-B312', currency, retail: 1500, sample: 900, tiers: [[100, 450], [500, 370], [1000, 325], [5000, 280]],
    lead: [10, 22], ready: true, custom: true, grams: 84, shipping: 400,
    title: { en: 'Soft bucket hat with stitched brim, slate green', zh: '软身渔夫帽 车线帽檐 灰绿色' },
    description: {
      en: 'A plain, soft bucket hat in a grey-green that sits between olive and slate. The brim is stitched in rows and holds a bend if you shape it by hand. It packs flat into a jacket pocket. No label on the outside, so your side tag will stand out.',
      zh: '素面软身渔夫帽，介于军绿和石板灰之间的灰绿色。帽檐多道车线，手捏一下就能定形。可以压平放进外套口袋。外面不带标，方便您加侧标。',
    },
    specs: [['material', 'Washed cotton-type fabric', '水洗棉类面料'], ['brim', 'Soft, stitched, 6 cm', '软檐，车线，6厘米'], ['care', 'Machine wash cold', '冷水机洗']],
    tags: ['bucket hat', 'plain', '渔夫帽', '素色'], colors: [{ en: 'Slate green', zh: '灰绿', hex: '#6C776C' }, { en: 'Sand', zh: '沙色', hex: '#CDB991' }, black], sizes: each, stock: 830,
  },
  {
    id: 'brown-crochet-straw-sun-hat', org, category: 'straw-hats', sku: 'YT-S401', currency, retail: 2800, sample: 1600, tiers: [[100, 920], [300, 800], [1000, 710]],
    lead: [20, 35], grams: 130, shipping: 500,
    title: { en: 'Crocheted straw sun hat with tie cord, brown', zh: '钩编草帽 系绳帽围 棕色' },
    description: {
      en: 'A wide-brim sun hat crocheted by hand in brown raffia-type straw. A thin cord of the same colour ties round the crown, and the brim can be worn turned up or pulled down. Hand work means small differences in shape. Steam it lightly if it gets bent in a suitcase.',
      zh: '手工钩编宽檐草帽，棕色拉菲草质感，帽围系一根同色细绳，帽檐上翻、下压都好看。手工活，每顶形状会有细微差别。装箱压变形的话，用蒸汽轻轻熏一下就能恢复。',
    },
    specs: [['material', 'Raffia-type straw, crocheted', '拉菲草质感草料，钩编'], ['brim', 'Wide, 9 cm, flexible', '宽檐，9厘米，可塑形'], ['care', 'Keep dry, steam to reshape', '保持干燥，蒸汽整形']],
    tags: ['straw hat', 'sun hat', 'beach', '草帽', '遮阳帽'], colors: [{ en: 'Brown', zh: '棕色', hex: '#8A5A34' }, { en: 'Natural', zh: '本色', hex: '#D8B983' }], sizes: ['56-58 cm', '59-60 cm'], stock: 260,
  },
  {
    id: 'tan-straw-fedora-striped-band', org, category: 'straw-hats', sku: 'YT-S416', currency, retail: 2400, sample: 1400, tiers: [[100, 780], [300, 670], [1000, 590]],
    lead: [18, 32], custom: true, grams: 88, shipping: 500,
    title: { en: 'Short-brim straw fedora with striped band, tan', zh: '短檐编织草礼帽 条纹帽带 棕褐色' },
    description: {
      en: 'A short-brim fedora in tan woven straw. The grosgrain-type band is striped in navy, red and cream and can be changed for your own colours from 300 pieces. An inner sweatband keeps it comfortable on hot days.',
      zh: '短檐小礼帽，棕褐色编织草面。罗缎质感帽带，藏青、红、米色条纹，300顶以上可以换成您的配色。内有吸汗带，夏天戴不闷。',
    },
    specs: [['material', 'Woven straw-type material', '编织草类材质'], ['brim', 'Short, 4.5 cm', '短檐，4.5厘米'], ['lining', 'Sweatband', '吸汗带']],
    tags: ['fedora', 'straw', 'summer', '礼帽', '草帽'], colors: [{ en: 'Tan, striped band', zh: '棕褐配条纹带', hex: '#C49A63' }], sizes: each, stock: 340,
  },
];
