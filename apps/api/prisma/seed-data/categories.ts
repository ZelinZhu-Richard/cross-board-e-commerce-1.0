import type { Bi } from './types.js';

export interface CategorySeed { slug: string; names: Bi; photo: string; children?: CategorySeed[] }

export const CATEGORIES: CategorySeed[] = [
  {
    slug: 'bags', names: { en: 'Bags', zh: '箱包' }, photo: 'burgundy-leather-backpack',
    children: [
      { slug: 'backpacks', names: { en: 'Backpacks', zh: '双肩包' }, photo: 'charcoal-woven-backpack' },
      { slug: 'tote-bags', names: { en: 'Tote bags', zh: '托特包' }, photo: 'white-cotton-tote' },
      { slug: 'duffel-bags', names: { en: 'Duffel bags', zh: '旅行袋' }, photo: 'tan-canvas-duffel' },
      { slug: 'crossbody-bags', names: { en: 'Crossbody bags', zh: '斜挎包' }, photo: 'black-camera-crossbody' },
      { slug: 'briefcases', names: { en: 'Briefcases', zh: '公文包' }, photo: 'dark-brown-leather-satchel' },
    ],
  },
  {
    slug: 'hats', names: { en: 'Hats', zh: '帽子' }, photo: 'tan-straw-fedora-striped-band',
    children: [
      { slug: 'baseball-caps', names: { en: 'Baseball caps', zh: '棒球帽' }, photo: 'mustard-yellow-baseball-cap' },
      { slug: 'trucker-caps', names: { en: 'Trucker caps', zh: '卡车帽' }, photo: 'white-black-trucker-cap' },
      { slug: 'beanies', names: { en: 'Beanies', zh: '针织帽' }, photo: 'yellow-cable-knit-pom-beanie' },
      { slug: 'bucket-hats', names: { en: 'Bucket hats', zh: '渔夫帽' }, photo: 'butterfly-print-bucket-hat' },
      { slug: 'straw-hats', names: { en: 'Straw hats', zh: '草帽' }, photo: 'brown-crochet-straw-sun-hat' },
    ],
  },
  {
    slug: 'shirts', names: { en: 'Shirts', zh: '衬衫与T恤' }, photo: 'oxford-dress-shirts-trio',
    children: [
      { slug: 't-shirts', names: { en: 'T-shirts', zh: 'T恤' }, photo: 'white-crewneck-tee' },
      { slug: 'polo-shirts', names: { en: 'Polo shirts', zh: 'Polo衫' }, photo: 'white-polo-shirt' },
      { slug: 'linen-shirts', names: { en: 'Linen-look shirts', zh: '亚麻风上衣' }, photo: 'off-white-linen-henley' },
      { slug: 'dress-shirts', names: { en: 'Dress shirts', zh: '正装衬衫' }, photo: 'oxford-dress-shirts-trio' },
      { slug: 'overshirts', names: { en: 'Overshirts', zh: '衬衫外套' }, photo: 'red-plaid-overshirt' },
    ],
  },
  {
    slug: 'shoes', names: { en: 'Shoes', zh: '鞋类' }, photo: 'brown-chelsea-boots',
    children: [
      { slug: 'sneakers', names: { en: 'Sneakers', zh: '休闲运动鞋' }, photo: 'multicolour-chunky-sneakers' },
      { slug: 'loafers', names: { en: 'Loafers', zh: '乐福鞋' }, photo: 'brown-leather-penny-loafers' },
      { slug: 'boots', names: { en: 'Boots', zh: '靴子' }, photo: 'dark-brown-lace-up-boots' },
      { slug: 'sandals', names: { en: 'Sandals', zh: '凉鞋' }, photo: 'burgundy-platform-sandals' },
      { slug: 'dress-shoes', names: { en: 'Dress shoes', zh: '正装皮鞋' }, photo: 'teal-wingtip-brogues' },
    ],
  },
];
