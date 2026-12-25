import type { Locale } from './locale.js';

/**
 * Where bags, hats, shirts and shoes are made, in both languages. A supplier types its city once, so
 * without this a Chinese reader sees "Wenzhou" and an English reader sees 温州. Unknown places stay as typed.
 */
const CITIES: [en: string, zh: string][] = [
  ['Guangzhou', '广州'], ['Shenzhen', '深圳'], ['Dongguan', '东莞'], ['Foshan', '佛山'], ['Huizhou', '惠州'], ['Zhongshan', '中山'], ['Shantou', '汕头'], ['Heyuan', '河源'],
  ['Hangzhou', '杭州'], ['Ningbo', '宁波'], ['Wenzhou', '温州'], ['Taizhou', '台州'], ['Yiwu', '义乌'], ['Jinhua', '金华'], ['Shaoxing', '绍兴'], ['Jiaxing', '嘉兴'], ['Huzhou', '湖州'], ['Pinghu', '平湖'],
  ['Quanzhou', '泉州'], ['Jinjiang', '晋江'], ['Shishi', '石狮'], ['Putian', '莆田'], ['Xiamen', '厦门'], ['Fuzhou', '福州'],
  ['Shanghai', '上海'], ['Suzhou', '苏州'], ['Changshu', '常熟'], ['Wuxi', '无锡'], ['Nantong', '南通'], ['Nanjing', '南京'], ['Changzhou', '常州'],
  ['Qingdao', '青岛'], ['Jinan', '济南'], ['Weihai', '威海'], ['Yantai', '烟台'], ['Rizhao', '日照'], ['Baoding', '保定'], ['Baigou, Baoding', '保定白沟'], ['Baigou', '白沟'], ['Shijiazhuang', '石家庄'],
  ['Beijing', '北京'], ['Tianjin', '天津'], ['Chengdu', '成都'], ['Chongqing', '重庆'], ['Wuhan', '武汉'], ['Zhengzhou', '郑州'], ['Changsha', '长沙'], ['Nanchang', '南昌'], ['Hefei', '合肥'], ['Xi’an', '西安'], ['Dalian', '大连'],
  ['Hong Kong', '香港'], ['Taipei', '台北'], ['Ho Chi Minh City', '胡志明市'], ['Hanoi', '河内'], ['Porto', '波尔图'], ['Lisbon', '里斯本'], ['Milan', '米兰'], ['Florence', '佛罗伦萨'], ['Istanbul', '伊斯坦布尔'], ['Dhaka', '达卡'],
  ['León', '莱昂'], ['León, Guanajuato', '瓜纳华托州莱昂'], ['Portland, Oregon', '俄勒冈州波特兰'], ['Toronto', '多伦多'], ['New York', '纽约'], ['Los Angeles', '洛杉矶'], ['London', '伦敦'],
];
const key = (s: string) => s.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f’' ]/g, '').replace(/市$/, '');
const INDEX = new Map(CITIES.flatMap(([en, zh]) => [[key(en), { en, zh }], [key(zh), { en, zh }]] as const));

export const cityName = (city: string, locale: Locale): string => INDEX.get(key(city))?.[locale] ?? city.trim();

/** "Wenzhou, China" or 中国温州: from small to large in English, from large to small in Chinese. */
export function placeText(city: string | null | undefined, country: string, locale: Locale): string {
  const name = city?.trim() ? cityName(city, locale) : '';
  if (!name || name === country) return country;
  if (locale === 'zh') return /^\p{Script=Han}/u.test(name) ? country + name : `${country} ${name}`;
  return `${name}, ${country}`;
}
