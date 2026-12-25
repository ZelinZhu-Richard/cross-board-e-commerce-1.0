import { HALF, ONE, rat, type Rat } from './rational.js';

export type Unit =
  | { k: 'money'; c: string; f: Rat }
  | { k: 'measure'; c: string; f: Rat; per?: string }
  | { k: 'percent' }
  /** 折: 8折 means "pay 80%", so 20% off. */
  | { k: 'zhe' }
  /** 成: 3成 is 30%. */
  | { k: 'cheng' }
  /** 15号 / 15日. */
  | { k: 'day' }
  /** 2027年 or 3年. */
  | { k: 'year' }
  /** 42码: a size, or yards. */
  | { k: 'ma' }
  /** A counting word. It never matters which one. */
  | { k: 'count' };

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
export const alternation = (words: Iterable<string>): string =>
  [...words].sort((a, b) => b.length - a.length).map(escape).join('|');

function table<T>(rows: [string, T][]): Map<string, T> {
  const map = new Map<string, T>();
  for (const [words, value] of rows) for (const w of words.split('|')) map.set(w.toLowerCase(), value);
  return map;
}

const money = (c: string, f: Rat = ONE): Unit => ({ k: 'money', c, f });
const measure = (c: string, f: Rat = ONE, per?: string): Unit => ({ k: 'measure', c, f, per });
const COUNT: Unit = { k: 'count' };

/** Before the number: $35, RMB 35, 人民币35. */
export const MONEY_PREFIX = table<string>([
  ['US$|USD$|$|USD|US $|美金|美元', 'USD'],
  ['¥|RMB|CNY|RMB¥|CN¥|人民币', 'CNY'],
  ['€|EUR|欧元', 'EUR'],
  ['£|GBP|英镑', 'GBP'],
  ['HK$|HKD|港币|港元', 'HKD'],
  ['A$|AU$|AUD|澳元|澳币', 'AUD'],
  ['C$|CA$|CAD|加元|加币', 'CAD'],
  ['S$|SG$|SGD|新币', 'SGD'],
  ['NT$|TWD|台币', 'TWD'],
  ['JP¥|JPY|日元|日币', 'JPY'],
  ['₩|KRW|韩元|韩币', 'KRW'],
  ['₫|VND|越南盾', 'VND'],
  ['₹|INR|卢比', 'INR'],
  ['₽|RUB|卢布', 'RUB'],
  ['฿|THB|泰铢', 'THB'],
  ['R$|BRL', 'BRL'],
  ['MXN', 'MXN'],
  ['AED', 'AED'],
  ['CHF', 'CHF'],
]);

const CENT = rat(1, 100);
export const ZH_MONEY = table<Unit>([
  ['块|块钱|元|元钱|元人民币|块人民币|人民币', money('CNY')],
  ['毛钱|角钱', money('CNY', rat(1, 10))],
  ['分钱', money('CNY', CENT)],
  ['美金|美元|美刀|刀', money('USD')],
  ['美分', money('USD', CENT)],
  ['欧元|欧', money('EUR')],
  ['英镑', money('GBP')],
  ['港币|港元|港纸', money('HKD')],
  ['澳元|澳币', money('AUD')],
  ['加元|加币', money('CAD')],
  ['新币|新加坡元', money('SGD')],
  ['台币|新台币', money('TWD')],
  ['日元|日币', money('JPY')],
  ['韩元|韩币', money('KRW')],
  ['越南盾', money('VND')],
  ['卢比', money('INR')],
  ['卢布', money('RUB')],
  ['泰铢', money('THB')],
  ['迪拉姆', money('AED')],
  ['瑞士法郎', money('CHF')],
]);

export const EN_MONEY = table<Unit>([
  ['yuan|rmb|cny|kuai|chinese yuan|yuan rmb|renminbi|¥', money('CNY')],
  ['jiao|mao', money('CNY', rat(1, 10))],
  ['fen', money('CNY', CENT)],
  ['usd|us dollar|us dollars|u.s. dollars|american dollars|dollar|dollars|buck|bucks|us$|$', money('USD')],
  ['cent|cents|us cents', money('USD', CENT)],
  ['eur|euro|euros|€', money('EUR')],
  ['gbp|pounds sterling|british pounds|quid|£', money('GBP')],
  ['hkd|hong kong dollars|hk dollars', money('HKD')],
  ['aud|australian dollars', money('AUD')],
  ['cad|canadian dollars', money('CAD')],
  ['sgd|singapore dollars', money('SGD')],
  ['twd|taiwan dollars', money('TWD')],
  ['jpy|yen|japanese yen', money('JPY')],
  ['krw|won|korean won', money('KRW')],
  ['vnd|dong', money('VND')],
  ['inr|rupees|rupee', money('INR')],
  ['rub|rubles|roubles', money('RUB')],
  ['thb|baht', money('THB')],
  ['brl|reais', money('BRL')],
  ['mxn|mexican pesos', money('MXN')],
  ['aed|dirhams|dirham', money('AED')],
  ['chf|swiss francs', money('CHF')],
]);


export const ZH_MEASURE = table<Unit>([
  ['毫米', measure('mm')],
  // 丝 is a hundredth of a millimetre, for polybags and film.
  ['丝', measure('mm', CENT)],
  ['厘米|公分', measure('cm')],
  ['米|公尺', measure('m', ONE, 'm')],
  ['公里|千米', measure('km')],
  ['英寸|英吋|吋|寸', measure('inch')],
  ['英尺|英呎', measure('ft')],
  ['尺|市尺', measure('chi')],
  ['公斤|千克', measure('kg', ONE, 'kg')],
  ['斤|市斤', measure('kg', HALF, 'jin')],
  ['克', measure('g', ONE, 'g')],
  ['克重|克每平方米|克每平方|克每平米|克/平方米|克/平方|克/平米|克/平|克/㎡|克/m²|克/m2', measure('gsm')],
  ['毫克', measure('mg')],
  ['吨|公吨', measure('t', ONE, 't')],
  ['磅', measure('lb', ONE, 'lb')],
  ['盎司|安士|安', measure('oz', ONE, 'oz')],
  ['升|公升', measure('l', ONE, 'l')],
  ['毫升', measure('ml')],
  ['平方米|平米|平方|㎡', measure('sqm', ONE, 'sqm')],
  ['平方英尺|平方尺', measure('sqft', ONE, 'sqft')],
  ['立方米|立方|m³', measure('cbm', ONE, 'cbm')],
  ['码布', measure('yd', ONE, 'yd')],
  ['天|日内|日之内|日以内|天内', measure('day')],
  ['工作日|个工作日|工作天', measure('workday')],
  ['周|星期|礼拜', measure('week')],
  ['个月|月内', measure('month')],
  ['小时|钟头|个钟', measure('hour')],
  ['分钟', measure('minute')],
  ['秒|秒钟', measure('second')],
  ['摄氏度|℃|°C', measure('degC')],
  ['华氏度|℉|°F', measure('degF')],
  ['度|°', measure('deg')],
]);

export const EN_MEASURE = table<Unit>([
  ['mm|mms|millimeter|millimeters|millimetre|millimetres', measure('mm')],
  ['cm|cms|centimeter|centimeters|centimetre|centimetres', measure('cm')],
  ['m|meter|meters|metre|metres|mtr|mtrs', measure('m', ONE, 'm')],
  ['km|kms|kilometer|kilometers|kilometre|kilometres', measure('km')],
  ['inch|inches|in', measure('inch')],
  ['ft|foot|feet', measure('ft')],
  ['chi', measure('chi')],
  ['yd|yds|yard|yards', measure('yd', ONE, 'yd')],
  ['kg|kgs|kilo|kilos|kilogram|kilograms|kilogramme|kilogrammes', measure('kg', ONE, 'kg')],
  ['jin|catty|catties', measure('kg', HALF, 'jin')],
  ['g|gr|gram|grams|gramme|grammes', measure('g', ONE, 'g')],
  [
    'gsm|g/m2|g/m²|g/㎡|g/sqm|g/sq m|g per sqm|g per m2|grams per square meter|grams per square metre|gram per square meter|grams/m2|grams/m²|grams/sqm',
    measure('gsm'),
  ],
  ['mg|milligram|milligrams', measure('mg')],
  ['ton|tons|tonne|tonnes|metric ton|metric tons|mt', measure('t', ONE, 't')],
  ['lb|lbs|pound|pounds', measure('lb', ONE, 'lb')],
  ['oz|ozs|ounce|ounces', measure('oz', ONE, 'oz')],
  ['l|liter|liters|litre|litres|ltr', measure('l', ONE, 'l')],
  ['ml|milliliter|milliliters|millilitre|millilitres', measure('ml')],
  ['sqm|sq m|sq. m|m2|m²|㎡|square meter|square meters|square metre|square metres', measure('sqm', ONE, 'sqm')],
  ['sqft|sq ft|sq. ft|ft2|ft²|square foot|square feet', measure('sqft', ONE, 'sqft')],
  ['cbm|m3|m³|cubic meter|cubic meters|cubic metre|cubic metres', measure('cbm', ONE, 'cbm')],
  ['day|days|calendar day|calendar days', measure('day')],
  ['working day|working days|business day|business days|workday|workdays|work days', measure('workday')],
  ['week|weeks|wk|wks', measure('week')],
  ['month|months|mo|mos', measure('month')],
  ['year|years|yr|yrs', measure('year')],
  ['hour|hours|hr|hrs|h', measure('hour')],
  ['minute|minutes|min|mins', measure('minute')],
  ['second|seconds|sec|secs', measure('second')],
  ['°c|℃|deg c|degrees c|degree c|degrees celsius|celsius|°celsius', measure('degC')],
  ['°f|℉|deg f|degrees f|degrees fahrenheit|fahrenheit', measure('degF')],
  ['degree|degrees|°', measure('deg')],
]);

/** Words after which a unit reading is wrong: 3米色 is not 3 metres. */
export const ZH_UNIT_GUARD: Record<string, RegExp> = {
  块: /^(?:布|皮|面料|料|板|海绵|色|样|绒|儿|毛巾|手表|去|来|发|走|寄|做(?!不|得|下来)|买|下单|出货|拼|装)/,
  元: /^(?:素|件|旦|宵)/,
  刀: /^(?:模|具|片|口|刃|版)/,
  欧: /^(?:码|洲|美|标|版|式|规)/,
  米: /^(?:色|白|黄|兰|灰|棕|奇|老)/,
  克: /^(?:拉)/,
  安: /^(?:全|排|装|心|检)/,
  升: /^(?:级)/,
  天: /^(?:然|鹅|猫|津|丝|蓝)/,
  周: /^(?:年|末|边|围|到|[一二三四五六日天](?![次个件双款箱百千万]))/,
  星期: /^(?:[一二三四五六日天](?![次个件双款箱百千万]))/,
  礼拜: /^(?:[一二三四五六日天](?![次个件双款箱百千万]))/,
  年: /^(?:级|货|轻|会)/,
  度: /^(?:假)/,
  码: /^(?:头|数|垛)/,
  号: /^(?:召)/,
  寸: /^(?:照)/,
  尺: /^(?:码|寸)/,
  丝: /^(?:印|绸|带|绒|网|巾|袜|棉|光|质|滑|线|毛|绢|瓜)/,
  平方: /^(?:尺|英)/,
  成: /^(?:品|本|为|功|份|立|人|分|年|交|都|衣|型|套|员|长|果|熟|行)/,
  折: /^(?:钱包|伞|叠|页|边|包|款|卡包|式|痕|角|扣(?:钱包|伞))/,
};

/** Counting words that make a bare Chinese digit a quantity. */
export const ZH_COUNTERS = new Set(
  (
    '个件双条只顶套款种箱包袋盒捆卷批次张片粒颗对把台辆家位人名层排组份支根本册封瓶罐桶柜车托票笔项倍步色级档股针孔格段圈道部座期轮遍趟回打扎串枚朵滴束幅副间单板类口楼'
  ).split(''),
);

/** 一 plus one of these is an idiom, not a count: 一口价, 一次性, 一部分. */
export const ONE_IDIOM = /^一(?:口价|次性|部分|条龙|个劲|把手|道去|双两好|回事|家人|层不变|对一)/;

/** Chinese phrases that contain a numeral but are not quantities, with any values they can absorb. */
export const ZH_IDIOMS: [string, ...string[]][] = [
  ['统一'], ['唯一'], ['万一'], ['之一'], ['单一'], ['同一'], ['任一'], ['逐一'], ['专一'], ['一律'],
  ['百八十'], ['千八百'],
  // Split leather and top grain, not two layers.
  ['二层皮'], ['二层牛皮'], ['二层革'], ['头层皮'],
  ['全棉', '%100'], ['纯棉', '%100'], ['全毛', '%100'], ['纯羊毛', '%100'], ['真皮', '%100'], ['纯皮', '%100'], ['完全', '%100'],
  ['十分'], ['十字'], ['十足'], ['十全'], ['五金'], ['百分百'],
  ['两码事'], ['四面八方'], ['三番五次'], ['五颜六色'], ['七上八下'], ['乱七八糟'], ['七七八八'], ['五花八门'],
  ['四平八稳'], ['三三两两'], ['三言两语'], ['横七竖八'], ['五湖四海'], ['一五一十'], ['四舍五入'], ['一来二去'],
  ['三天两头'], ['不管三七二十一'], ['四通八达'], ['接二连三'], ['丢三落四'], ['三心二意'], ['不三不四'], ['一年四季'],
  ['一天到晚'], ['五一劳动节'], ['五一假期'], ['五一放假'], ['五一节'], ['五一期间'], ['五一前'], ['五一后'],
  ['十一假期'], ['十一放假'], ['十一长假'], ['十一黄金周'], ['国庆十一'], ['三八妇女节'], ['三八节'], ['六一儿童节'],
  ['双十一', '11'], ['双11', '11'], ['双十二', '12'], ['双12', '12'],
  ['三合一', '3', '1'], ['二合一', '2', '1'], ['四合一', '4', '1'], ['五合一', '5', '1'], ['多合一', '1'],
  ['一分钱一分货'], ['一分价钱一分货'], ['两全其美'],
  ['买一送一', '1', '1'], ['买二送一', '2', '1'], ['买三送一', '3', '1'],
  ['一对一', '1', '1'], ['百分之百'],
  ['第三方'], ['黑五', 'W5'], ['黑色星期五', 'W5'],
  ['七分袖', '3/4'], ['七分裤', '3/4'], ['九分裤', '9/10'], ['五分袖', '1/2'], ['五分裤', '1/2'], ['三分袖'],
  ['半成品'], ['半身裙'], ['半自动'], ['半袖', '1/2'], ['半拉链', '1/2'], ['半码', '1/2'], ['半高', '1/2'], ['半掌', '1/2'],
  ['上半年', '1/2'], ['下半年', '1/2'], ['上半月', '1/2'], ['下半月', '1/2'], ['上半', '1/2'], ['下半', '1/2'],
  ['多半', '1/2'], ['大半', '1/2'], ['另一半', '1/2'],
  ['三包服务'], ['三包政策'], ['三包期'],
];

export const EN_COUNTERS = new Set(
  (
    'pcs pc piece pieces pce pces ctn ctns carton cartons set sets pair pairs prs pr unit units box boxes bag bags hat hats cap caps ' +
    'shirt shirts shoe shoes sneaker sneakers tee tees tote totes backpack backpacks style styles color colors colour colours size sizes ' +
    'sample samples order orders roll rolls item items design designs pack packs pallet pallets container containers layer layers ' +
    'pocket pockets strap straps handle handles zipper zippers button buttons eyelet eyelets stitch stitches ply ' +
    'people person persons worker workers line lines factory factories supplier suppliers customer customers ' +
    'time times batch batches shipment shipments sku skus model models kind kinds type types photo photos picture pictures ' +
    'print prints logo logos label labels tag tags sticker stickers mold molds mould moulds option options version versions ' +
    'ea x ct qty panel panels sheet sheets bundle bundles extra spare more left-over way ways'
  ).split(' '),
);

export const MONTHS: Record<string, string> = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
};

export const SYMBOL: Record<string, string> = {
  CNY: 'CN¥', USD: '$', EUR: '€', GBP: '£', HKD: 'HK$', AUD: 'A$', CAD: 'C$', SGD: 'S$', JPY: 'JP¥',
};
export const UNIT_LABEL: Record<string, [string, string]> = {
  day: ['day', 'days'], workday: ['working day', 'working days'], week: ['week', 'weeks'], month: ['month', 'months'],
  year: ['year', 'years'], hour: ['hour', 'hours'], minute: ['min', 'min'], second: ['sec', 'sec'],
  degC: ['°C', '°C'], degF: ['°F', '°F'], deg: ['°', '°'], l: ['L', 'L'], sqm: ['m²', 'm²'], sqft: ['sq ft', 'sq ft'],
  cbm: ['CBM', 'CBM'], inch: ['in', 'in'],
};

/** Fabric words that turn "220克" / "220g" into a weight per square metre. */
export const FABRIC =
  /棉|面料|(?:卡|白板|灰板|面板|瓦楞|铜版|牛皮)纸|帆布|布|T恤|针织|牛津|卫衣|涤|珠地|毛圈|抓绒|摇粒绒|斜纹|平纹|华夫格|cotton|fabric|fleece|jersey|terry|canvas|piqu|\btees?\b|t-?shirt|oxford|twill|poly|(?:grey|gray|card|paper)\s?board|(?:kraft|card|coated)\s(?:paper|stock)/i;

export { COUNT };
