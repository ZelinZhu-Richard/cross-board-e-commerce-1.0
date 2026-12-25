/**
 * Different words buyers and suppliers use for one thing, in both languages, lower case and singular.
 * Only true equivalents belong here: a listing found through another word must still be what was asked for.
 */
export const SAME_WORDS: string[][] = [
  ['t-shirt', 'tshirt', 'tee', 't恤', 't恤衫'],
  ['shirt', 'blouse'],
  ['衬衫', '衬衣'],
  ['sneaker', 'trainer', '运动鞋', '休闲鞋', '球鞋'],
  ['backpack', 'rucksack', '双肩包', '双肩背包', '背包', '书包'],
  ['tote', '托特包', '帆布袋'],
  ['briefcase', '公文包'],
  ['laptop', '电脑', '笔记本'],
  ['棒球帽', '鸭舌帽'],
  ['beanie', '针织帽', '毛线帽'],
  ['custom', 'customised', 'customized', 'customisable', 'customizable', 'personalised', 'personalized', 'bespoke', '定制', '订制', '定做', '订做'],
  ['uniform', 'workwear', '工服', '工作服', '制服'],
  ['winter', '冬季', '冬天', '秋冬', '冬'],
  ['summer', '夏季', '夏天', '夏'],
  ['cotton', '纯棉', '全棉', '棉'],
];
