import { describe, expect, it } from 'vitest';
import { checkFigures, extractFigures } from '../src/figures.js';
import { scan } from '../src/figures/scan.js';
import type { Locale } from '../src/locale.js';

/** [text, locale, expected keys in order] */
const EXTRACT: [string, Locale, string[]][] = [
  // Chinese numerals and mixed forms
  ['1.5万', 'zh', ['number:15000']],
  ['1万5', 'zh', ['number:15000']],
  ['1万5千件', 'zh', ['number:15000']],
  ['三千五', 'zh', ['number:3500']],
  ['三千五百双', 'zh', ['number:3500']],
  ['两百', 'zh', ['number:200']],
  ['两百五', 'zh', ['number:250']],
  ['一百零五个', 'zh', ['number:105']],
  ['一千零五十', 'zh', ['number:1050']],
  ['一万两千件', 'zh', ['number:12000']],
  ['两亿', 'zh', ['number:200000000']],
  ['1.2亿', 'zh', ['number:120000000']],
  ['三百万', 'zh', ['number:3000000']],
  ['一点五万', 'zh', ['number:15000']],
  ['二十五个', 'zh', ['number:25']],
  ['十个', 'zh', ['number:10']],
  ['10来个', 'zh', ['number:10']],
  ['一打', 'zh', ['number:12']],
  ['3打', 'zh', ['number:36']],
  ['一半', 'zh', ['number:0.5']],
  ['两三百件', 'zh', ['number:200', 'number:300']],
  ['十七八个', 'zh', ['number:17', 'number:18']],
  ['10w件', 'zh', ['number:100000']],
  ['１５，０００件', 'zh', ['number:15000']],
  ['５００件', 'zh', ['number:500']],
  ['叁仟伍佰元', 'zh', ['money:CNY:3500']],
  ['3-5万件', 'zh', ['number:30000', 'number:50000']],
  ['5000-1万件', 'zh', ['number:5000', 'number:10000']],
  ['一百一个', 'zh', ['number:100', 'number:1']],
  // English numbers
  ['15k', 'en', ['number:15000']],
  ['1.5 million', 'en', ['number:1500000']],
  ['two hundred', 'en', ['number:200']],
  ['two hundred and fifty pieces', 'en', ['number:250']],
  ['twenty-five', 'en', ['number:25']],
  ['two thousand five hundred', 'en', ['number:2500']],
  ['a dozen', 'en', ['number:12']],
  ['half a dozen', 'en', ['number:6']],
  ['3 dozen', 'en', ['number:36']],
  ['half', 'en', ['number:0.5']],
  ['a hundred', 'en', ['number:100']],
  ['15,000 pcs', 'en', ['number:15000']],
  ['1,234.50', 'en', ['number:1234.5']],
  ['one third', 'en', ['number:1/3']],
  ['5 1/2 inches', 'en', ['measure:inch:5.5']],
  ['two and a half months', 'en', ['measure:month:2.5']],
  ['3-5k pcs', 'en', ['number:3000', 'number:5000']],
  // Money
  ['¥35', 'zh', ['money:CNY:35']],
  ['￥35', 'zh', ['money:CNY:35']],
  ['RMB 35', 'en', ['money:CNY:35']],
  ['35元', 'zh', ['money:CNY:35']],
  ['3块5', 'zh', ['money:CNY:3.5']],
  ['三块五一个', 'zh', ['money:CNY:3.5', 'number:1']],
  ['3块5毛', 'zh', ['money:CNY:3.5']],
  ['10块3个', 'zh', ['money:CNY:10', 'number:3']],
  ['5毛钱', 'zh', ['money:CNY:0.5']],
  ['两块半', 'zh', ['money:CNY:2.5']],
  ['5美金', 'zh', ['money:USD:5']],
  ['US$3.50', 'en', ['money:USD:3.5']],
  ['50 cents', 'en', ['money:USD:0.5']],
  ['€12', 'en', ['money:EUR:12']],
  ['$3-5', 'en', ['money:USD:3', 'money:USD:5']],
  ['30-35元', 'zh', ['money:CNY:30', 'money:CNY:35']],
  ['1.5万美金', 'zh', ['money:USD:15000']],
  ['$1.5m', 'en', ['money:USD:1500000']],
  ['$35 AUD', 'en', ['money:AUD:35']],
  // Percent
  ['八折', 'zh', ['percent:20']],
  ['8.5折', 'zh', ['percent:15']],
  ['八五折', 'zh', ['percent:15']],
  ['85折', 'zh', ['percent:15']],
  ['20% off', 'en', ['percent:20']],
  ['三成', 'zh', ['percent:30']],
  ['百分之三十', 'zh', ['percent:30']],
  ['百分之二点五', 'zh', ['percent:2.5']],
  ['3个点', 'zh', ['percent:3']],
  ['half price', 'en', ['percent:50']],
  ['30％', 'zh', ['percent:30']],
  // Measures
  ['42厘米', 'zh', ['measure:cm:42']],
  ['42公分', 'zh', ['measure:cm:42']],
  ['42 cm', 'en', ['measure:cm:42']],
  ['28寸', 'zh', ['measure:inch:28']],
  ['12"', 'en', ['measure:inch:12']],
  ['10斤', 'zh', ['measure:kg:5']],
  ['10 jin', 'en', ['measure:kg:5']],
  ['220克/平方米', 'zh', ['measure:gsm:220']],
  ['220 g/m²', 'en', ['measure:gsm:220']],
  ['克重220克', 'zh', ['measure:gsm:220']],
  ['12安帆布', 'zh', ['measure:oz:12']],
  ['20升', 'zh', ['measure:l:20']],
  ['两周', 'zh', ['measure:week:2']],
  ['3个月', 'zh', ['measure:month:3']],
  ['半个月', 'zh', ['measure:month:0.5']],
  ['两个半月', 'zh', ['measure:month:2.5']],
  ['一个半小时', 'zh', ['measure:hour:1.5']],
  ['30-35天', 'zh', ['measure:day:30', 'measure:day:35']],
  ['30 to 35 days', 'en', ['measure:day:30', 'measure:day:35']],
  ['两三天', 'zh', ['measure:day:2', 'measure:day:3']],
  ['15个工作日', 'zh', ['measure:workday:15']],
  ['30x20x15cm', 'en', ['measure:cm:30x20x15']],
  ['30*20*15厘米', 'zh', ['measure:cm:30x20x15']],
  ['30 × 20 × 15 cm', 'en', ['measure:cm:30x20x15']],
  ['30cm x 20cm x 15cm', 'en', ['measure:cm:30x20x15']],
  ['12" x 8" x 4"', 'en', ['measure:inch:12x8x4']],
  ['长30宽20高15厘米', 'zh', ['measure:cm:30x20x15']],
  ['L30 x W20 x H15 cm', 'en', ['measure:cm:30x20x15']],
  // Dates
  ['3月15日', 'zh', ['date:03-15']],
  ['三月十五号', 'zh', ['date:03-15']],
  ['March 15', 'en', ['date:03-15']],
  ['Mar 15th', 'en', ['date:03-15']],
  ['15 March 2027', 'en', ['date:2027-03-15']],
  ['2027-03-15', 'en', ['date:2027-03-15']],
  ['2027年3月15日', 'zh', ['date:2027-03-15']],
  ['15/03', 'en', ['date:03-15']],
  ['3月15日到20日', 'zh', ['date:03-15', 'date:03-20']],
  ['March 15-20', 'en', ['date:03-15', 'date:03-20']],
  ['下周三', 'zh', ['date:W3']],
  ['每周五千件', 'zh', ['number:5000']],
  ['下午3点半', 'zh', ['date:T15:30']],
  ['3:30pm', 'en', ['date:T15:30']],
  // Codes, sizes, splits
  ['BP-2201', 'en', ['code:BP-2201']],
  ['600D', 'en', ['code:600D']],
  ['YKK #5', 'en', ['code:YKK', 'number:5']],
  ['SBS', 'en', ['code:SBS']],
  ['Pantone 19-4052 TCX', 'en', ['code:PANTONE19-4052TCX']],
  ['潘通19-4052TCX', 'zh', ['code:PANTONE19-4052TCX']],
  ['AQL 2.5', 'en', ['code:AQL2.5']],
  ['ISO 9001', 'en', ['code:ISO9001']],
  ['EU 42', 'en', ['code:EU42']],
  ['欧码42', 'zh', ['code:EU42']],
  ['XXL', 'en', ['code:2XL']],
  ['30/70', 'en', ['number:30/70']],
  ['三七开', 'zh', ['number:30/70']],
  ['MOQ500', 'en', ['number:500']],
  ['500pcs', 'en', ['number:500']],
];

/** Nothing here is a quantity. */
const NOT_FIGURES: [string, Locale][] = [
  ['一下', 'zh'], ['一起', 'zh'], ['一般', 'zh'], ['第一', 'zh'], ['万一', 'zh'], ['一定', 'zh'], ['千万别', 'zh'],
  ['十分感谢', 'zh'], ['五金件', 'zh'], ['百搭款', 'zh'], ['千鸟格帽子', 'zh'], ['万向轮', 'zh'], ['统一颜色', 'zh'], ['二维码', 'zh'],
  ['便宜一点', 'zh'], ['几百个', 'zh'], ['三明治网布', 'zh'], ['乱七八糟', 'zh'], ['唯一的问题', 'zh'], ['稍等一会儿', 'zh'],
  ['one of', 'en'], ['first', 'en'], ['this one', 'en'], ['which one do you prefer?', 'en'], ['a few hundred', 'en'],
  ['someone will often attend', 'en'], ['You may march on', 'en'], ['T-shirt', 'en'], ['', 'en'], ['😀👍', 'zh'],
];

/** [Chinese, English]: right translations. Checked in both directions. */
const SAME: [string, string][] = [
  ['1万件', '10,000 pieces'],
  ['1万5千双', '15k pairs'],
  ['八折', '20% off'],
  ['三成定金', '30% deposit'],
  ['10斤', '10 jin'],
  ['10斤', '5 kg'],
  ['付一半', 'pay half'],
  ['先付一半定金', 'Pay a 50% deposit first'],
  ['这两款都可以', 'Both of these styles work'],
  ['请看一下这个样品', 'Please take a look at this sample'],
  ['我们一起确认一下，万一有问题第一时间告诉您', "Let's confirm together; if there is any problem we will tell you first"],
  ['寄一个样品', 'send a sample'],
  ['寄个样品', 'send 1 sample'],
  ['第二批货', 'the second batch'],
  ['三合一背包', '3-in-1 backpack'],
  ['五金要YKK的', 'The hardware must be YKK'],
  ['这款帆布包最低起订量500个，单价35元，交期30-35天。', 'The MOQ for this canvas bag is 500 pcs, unit price ¥35, lead time 30 to 35 days.'],
  ['付款方式三七开，定金30%，发货前付尾款70%。', 'Payment is 30/70: 30% deposit and 70% balance before shipment.'],
  ['付款三七开', '30% deposit, 70% balance'],
  ['尺寸30x20x15cm，用600D牛津布，YKK 5号拉链。', 'Size is 30 x 20 x 15 cm, 600D Oxford fabric, YKK #5 zipper.'],
  ['长30cm，宽20cm，高15cm', '30 cm long, 20 cm wide and 15 cm high'],
  ['长30宽20高15厘米', '30 cm long, 20 cm wide and 15 cm high'],
  ['棒球帽帽围58厘米，帽檐7厘米，刺绣高度5.5厘米。', 'The baseball cap has a 58 cm circumference, a 7 cm brim and 5.5 cm embroidery height.'],
  ['渔夫帽一打起批，每个2.8美金。', 'Bucket hats start at a dozen, $2.80 each.'],
  ['220克纯棉T恤，M码200件，L码300件，XL码100件。', '220 gsm cotton T-shirts: 200 pcs in M, 300 pcs in L, 100 pcs in XL.'],
  ['衬衫用40支纯棉，克重120克。', 'The shirts use 40s cotton, 120 gsm.'],
  ['衬衫3块5一件加工费，下单1000件以上打九折。', 'Shirt processing is ¥3.5 per piece, and orders above 1,000 pcs get 10% off.'],
  ['运动鞋尺码38-44码，每码50双。', 'The sneakers come in sizes 38-44, 50 pairs per size.'],
  ['鞋子欧码42有货，大概还有两百双。', 'EU 42 is in stock, about 200 pairs left.'],
  ['3月15日前出货，大约需要两个半月。', 'Ship before March 15; it takes about two and a half months.'],
  ['2027年3月15日之前到货', 'Must arrive before 2027-03-15'],
  ['下周三下午3点开会', 'Meeting next Wednesday at 3pm'],
  ['验货标准AQL 2.5，工厂有ISO 9001认证。', 'Inspection is at AQL 2.5 and the factory is ISO 9001 certified.'],
  ['颜色用Pantone 19-4052 TCX', 'Use Pantone 19-4052 TCX for the colour'],
  ['款号BP-2201和BP-2202各300个', '300 each of BP-2201 and BP-2202'],
  ['28寸行李箱，重4.5公斤', '28-inch suitcase, weighs 4.5 kg'],
  ['12安帆布，袋子容量20升', '12 oz canvas, bag capacity 20L'],
  ['半个月内可以交货', 'We can deliver within half a month'],
  ['样品费200元，大货下单后退还。', 'The sample fee is 200 yuan, refunded after the bulk order.'],
  ['十个工作日左右', 'around ten working days'],
  ['一周内回复', 'reply within a week'],
  ['最多便宜5个点', 'We can go down by 5% at most'],
  ['每个月产能8万双', 'Capacity is 80,000 pairs per month'],
  ['¥35/公斤', '¥35 per kg'],
  ['每公斤35元', '¥35/kg'],
  ['35元一斤', '35 yuan per jin'],
  ['价格是30到35块', 'The price is 30 to 35 RMB'],
  ['两三天就能打样', 'Sampling takes two or three days'],
  ['不良率千分之三', 'The defect rate is 0.3%'],
  ['三分之二的货已经做好', 'Two thirds of the goods are finished'],
  ['7-8折', '20-30% off'].reverse() as [string, string],
  ['四面弹面料，双色印花', '4-way stretch fabric, two-tone print'],
  ['涨到了1.2万美元', 'It went up to $12,000'],
  ['第三季度', 'Q3'],
  ['链接 https://example.com/p/2201?x=5 请看', 'See https://example.com/p/2201?x=5 please'],
  ['1、单价35元\n2、交期30天', '1. Unit price ¥35\n2. Lead time 30 days'],
  ['3XL加2元', 'Add ¥2 for XXXL'],
  ['千万别用错面料，一定要跟样品一样', 'Do not use the wrong fabric; it must match the sample'],
  ['每周五千件', '5,000 pcs per week'],
  ['一个40尺高柜大概能装8500个', 'A 40ft high cube holds about 8,500 pcs'],
  ['我们是15年的老厂，有200多名工人', 'We are a 15-year-old factory with more than 200 workers'],
  ['五一放假5天，5月6号恢复生产', 'We are off 5 days for Labour Day and resume production on May 6'],
  ['帽子每箱100个，纸箱60*40*35cm，毛重12公斤', 'Hats are packed 100 per carton, carton 60*40*35 cm, gross weight 12 kg'],
  ['双11之前必须到，不然就晚了', 'It must arrive before Double 11, otherwise it is too late'],
  ['先做两双样品，42码和43码各一双', 'Make two sample pairs first, one each in size 42 and size 43'],
  ['周一到周五都可以打电话', 'You can call Monday to Friday'],
  ['五百件可以做，但是单价要贵一块五', '500 pieces is possible, but the unit price goes up by ¥1.5'],
  ['每平方米180克的面料会不会太薄', 'Is 180 gsm fabric too thin?'],
  ['买十送一', 'Buy ten get one free'],
  ['一两天就好', 'It will be ready in a day or two'],
  ['3月底或4月初发货', 'Ship at the end of March or early April'],
  ['一天能做五百个', 'We can make 500 a day'],
  ['5月15号到20号之间', 'between May 15 and 20'],
  ['一米五长的带子', 'A strap 1.5 m long'],
  ['拿货价：1-99件45元，100-499件40元，500件以上36元', 'Wholesale: 1-99 pcs ¥45, 100-499 pcs ¥40, 500+ pcs ¥36'],
  ['总共12,500美元，已付3,750美元', 'Total is $12,500, with $3,750 paid'],
  ['每个九毛九', '¥0.99 each'],
  ['九五成新', '95% new'],
  ['两箱', 'Two (2) cartons'],
  ['S码10件，M码20件，L码30件', '10S 20M 30L'],
  ['您好，我们想做2000个托特包，目标价每个1.8美元。', "Hi, we'd like to make 2,000 tote bags with a target price of $1.80 each."],
  ['可以把起订量从500个降到300个吗？', 'Can you lower the MOQ from 500 to 300 pcs?'],
  ['我需要在10月10日之前收到货。', 'I need to receive the goods by October 10th.'],
  ['第一次下单，我们先订100双试试。', "For our first order, let's try 100 pairs."],
  ['请每个尺码寄一件样品：S、M、L、XL。', 'Please send one sample in each size: S, M, L and XL.'],
  ['肩带可以加长到120厘米吗？', 'Can the shoulder strap be extended to 120cm?'],
  ['如果质量好，我们每季度会返单5000件。', 'If the quality is good, we will reorder 5,000 pieces every quarter.'],
  ['上一批有3%的帽子有污渍。', '3% of the hats in the last batch had stains.'],
  ['我们收到了1,980件，不是2,000件，少了20件。', 'We received 1,980 pieces, not 2,000. 20 are missing.'],
  ['印刷是两个颜色还是三个颜色？', 'Is the print two or three colours?'],
  ['尾款什么时候付？发货前还是见提单后7天？', 'When is the balance due: before shipment or 7 days after B/L?'],
  ['这是我见过最好的一款。', 'This is one of the best styles I have seen.'],
  ['请在24小时内回复。', 'Please reply within 24 hours.'],
  ['羊毛占比不低于70%，其余30%为涤纶。', 'At least 70% wool, with the remaining 30% polyester.'],
  ['鞋垫厚5毫米，鞋盒尺寸33x21x12cm。', 'The insole is 5mm thick and the shoe box measures 33x21x12cm.'],
  ['我们有一家店在洛杉矶，两家在纽约。', 'We have one store in Los Angeles and two in New York.'],
  ['这件衬衫是十六支的还是二十一支的？', 'Is this shirt 16s or 21s?'],
  ['拉链用5号金属拉链', 'Use a #5 metal zipper'],
  ['预算大概是一万五到两万美金', 'The budget is about 15 to 20 thousand dollars'],
  ['预算大概是一万五到两万美金', 'The budget is about $15,000 to $20,000'],
  ['每件衬衫配2颗备用纽扣', 'Each shirt comes with 2 spare buttons'],
  ['胶袋上印一个条形码', 'Print a barcode on the polybag'],
  ['有两种选择：一是换面料，二是减数量', 'There are two options: change the fabric or reduce the quantity'],
  ['税率从25%降到了20%', 'The duty dropped from 25% to 20%'],
  ['请报1000、3000、5000件的价格', 'Please quote for 1000, 3000 and 5000 pcs'],
  ['前100名客户享受85折', 'The first 100 customers get 15% off'],
  ['一个月的生产周期太长了', 'A one-month production time is too long'],
  ['保修一年', 'One-year warranty'],
  ['质保12个月', '12-month warranty'],
  ['他们家报价比你低5毛', 'Their quote is ¥0.5 lower than yours'],
  ['二月份春节放假15天', '15 days off for Chinese New Year in February'],
  ['一箱24顶帽子，一共50箱，1200顶', '24 hats per carton, 50 cartons in total, 1,200 hats'],
  ['我明天早上9点给你打电话', 'I will call you at 9 am tomorrow'],
  ['厚度0.8-1.0mm的PU皮', '0.8-1.0 mm thick PU leather'],
  ['我都要，两个颜色各250', 'I will take both colours, 250 each'],
  ['大概七八成新', 'It is about 70-80% new'],
  ['重量大概一公斤多一点', 'It weighs a little over 1 kg'],
  ['客人要求A4大小的托特包，能放13寸笔记本', 'The client wants an A4-size tote that fits a 13" laptop'],
  ['单价含税38.5，不含税34', 'Unit price 38.5 with tax, 34 without tax'],
  ['黑色500件，白色300件，5月20号前交。', '500 black and 300 white, delivered by May 20.'],
  ['两边口袋都要加深3公分', 'Both side pockets need to be 3 cm deeper'],
  ['我不要第二个设计，要第三个', 'I want the third design, not the second one'],
  ['谢谢，合作愉快，一切顺利！', 'Thanks, a pleasure working with you. All the best!'],
  ['水温不超过30度', 'Water temperature up to 30°C'],
];

/** [source, source locale, target, target locale, keys missing, keys unexpected] */
const WRONG: [string, Locale, string, Locale, string[], string[]][] = [
  ['1.5万件', 'zh', '1,500 pieces', 'en', ['number:15000'], ['number:1500']],
  ['1万5', 'zh', '10,005', 'en', ['number:15000'], ['number:10005']],
  ['三千五', 'zh', '3,005', 'en', ['number:3500'], ['number:3005']],
  ['八折', 'zh', '80% off', 'en', ['percent:20'], ['percent:80']],
  ['20% off', 'en', '二折', 'zh', ['percent:20'], ['percent:80']],
  ['42厘米', 'zh', '42 inches', 'en', ['measure:cm:42'], ['measure:inch:42']],
  ['25.4 cm', 'en', '10英寸', 'zh', ['measure:cm:25.4'], ['measure:inch:10']],
  ['¥35', 'zh', '$35', 'en', ['money:CNY:35'], ['money:USD:35']],
  ['¥35', 'zh', '$4.90', 'en', ['money:CNY:35'], ['money:USD:4.9']],
  ['35元', 'zh', '35 pcs', 'en', ['money:CNY:35'], ['number:35']],
  ['10斤', 'zh', '10 kg', 'en', ['measure:kg:5'], ['measure:kg:10']],
  ['35元/斤', 'zh', '¥35/kg', 'en', ['measure:per:jin'], ['measure:per:kg']],
  ['30美元一打', 'zh', '$30 per piece', 'en', ['number:12'], []],
  ['30-35天', 'zh', '30 days', 'en', ['measure:day:35'], []],
  ['30-35天', 'zh', '30 to 45 days', 'en', ['measure:day:35'], ['measure:day:45']],
  ['two weeks', 'en', '两天', 'zh', ['measure:week:2'], ['measure:day:2']],
  ['15个工作日', 'zh', '15 days', 'en', ['measure:workday:15'], ['measure:day:15']],
  ['两个月', 'zh', 'a month', 'en', ['measure:month:2'], []],
  ['30x20x15cm', 'en', '20x30x15厘米', 'zh', ['measure:cm:30x20x15'], ['measure:cm:20x30x15']],
  ['30x20x15cm', 'en', '30x20x15', 'zh', ['measure:cm:30x20x15'], ['number:30x20x15']],
  ['3月15日', 'zh', 'March 5', 'en', ['date:03-15'], ['date:03-05']],
  ['3月15日', 'zh', 'March 15, 2027', 'en', ['date:03-15'], ['date:2027-03-15']],
  ['03/04', 'en', '4月3日', 'zh', ['date:3/4?'], ['date:04-03']],
  ['下周三', 'zh', 'next Tuesday', 'en', ['date:W3'], ['date:W2']],
  ['15号前发货', 'zh', 'Ship before the 20th', 'en', ['date:xx-15'], ['date:xx-20']],
  ['下午3点', 'zh', '3am', 'en', ['date:T15:00'], ['date:T03:00']],
  ['BP-2201', 'en', 'BP-2210', 'zh', ['code:BP-2201'], ['code:BP-2210']],
  ['600D polyester', 'en', '900D涤纶', 'zh', ['code:600D'], ['code:900D']],
  ['EU 42', 'en', '美码42', 'zh', ['code:EU42'], ['code:US42']],
  ['AQL 2.5', 'en', 'AQL 4.0', 'zh', ['code:AQL2.5'], ['code:AQL4']],
  ['YKK zipper', 'en', 'SBS拉链', 'zh', ['code:YKK'], ['code:SBS']],
  ['30/70', 'en', '七三开', 'zh', ['number:30/70'], ['number:70/30']],
  ['三七开', 'zh', '40% deposit, 60% balance', 'en', ['number:30/70'], ['percent:40', 'percent:60']],
  ['一个', 'zh', 'two pieces', 'en', [], ['number:2']],
  ['Send 3 samples', 'en', '寄一个样品', 'zh', ['number:3'], []],
  ['第三批', 'zh', 'the second batch', 'en', ['number:3'], ['number:2']],
  ['The MOQ is 500 pcs at $3.20, 30% deposit.', 'en', '起订量500件，单价2.3美元，定金30%。', 'zh', ['money:USD:3.2'], ['money:USD:2.3']],
  ['Black 500, white 500', 'en', '黑色和白色500件', 'zh', ['number:500'], []],
  ['棒球帽每顶12块5，起订量300顶。', 'zh', 'Baseball caps are ¥12.50 each.', 'en', ['number:300'], []],
  ['这款鞋交期45天', 'zh', 'Lead time for these shoes is 45 days, MOQ 200 pairs', 'en', [], ['number:200']],
  ['Shirts: 220 gsm, 15,000 pcs', 'en', '衬衫：200克/平方米，15000件', 'zh', ['measure:gsm:220'], ['measure:gsm:200']],
  ['零下5度', 'zh', '5 degrees', 'en', ['measure:deg:-5'], ['measure:deg:5']],
  ['42码的鞋', 'zh', '42 yards', 'en', ['number:42'], ['measure:yd:42']],
  ['百八十块', 'zh', '80 yuan', 'en', [], ['money:CNY:80']],
  ['二两', 'zh', '2 kg', 'en', ['measure:kg:0.1'], ['measure:kg:2']],
  ['每双配1个鞋盒', 'zh', '2 shoe boxes per pair', 'en', [], ['number:2']],
  ['不要超过两件', 'zh', 'no more than a few pieces', 'en', ['number:2'], []],
  ['一年质保', 'zh', 'one month warranty', 'en', ['measure:year:1'], ['measure:month:1']],
  ['1000件', 'zh', '1000 dozen', 'en', ['number:1000'], ['number:12000']],
  ['一美元', 'zh', 'one yuan', 'en', ['money:USD:1'], ['money:CNY:1']],
  ['一百二', 'zh', '102', 'en', ['number:120'], ['number:102']],
  ['100日元', 'zh', '100 yuan', 'en', ['money:JPY:100'], ['money:CNY:100']],
  ['买二送一', 'zh', 'buy three get one free', 'en', [], ['number:3']],
  ['四面弹', 'zh', '2-way stretch', 'en', [], ['number:2']],
  ['1'.repeat(70), 'en', `2${'1'.repeat(69)}`, 'zh', [`code:${'1'.repeat(70)}`], [`code:2${'1'.repeat(69)}`]],
  ['加一块钱', 'zh', 'add a bit', 'en', ['money:CNY:1'], []],
  ['12345678901234567890', 'en', '12345678901234567891', 'zh', ['number:12345678901234567890'], ['number:12345678901234567891']],
];

/** [Chinese, English]: right translations that are easy to doubt. Checked in both directions. */
const ALSO_SAME: [string, string][] = [
  ['满1000减100', '¥100 off when you spend ¥1,000'],
  ['满500包邮', 'Free shipping on orders over ¥500'],
  ['26年秋冬新款', 'New styles for autumn/winter 2026'],
  ['10.15号前要货', 'We need the goods before October 15'],
  ['重半斤', 'It weighs 250 g'],
  ['一双大概一斤', 'About 500 g per pair'],
  ['胶袋厚度5丝', 'The polybag is 0.05 mm thick'],
  ['等一刻钟', 'Wait fifteen minutes'],
  ['40尺高柜', '40HQ container'],
  ['40尺高柜', "40' HQ"],
  ['一个20尺柜', "one 20' container"],
  ['质保半年', 'six-month warranty'],
  ['质保半年', '6 months warranty'],
  ['一分钱一分货', 'You get what you pay for'],
  ['八角帽', 'newsboy cap'],
  ['六角扣', 'hexagonal buckle'],
  ['黑白两色', 'black and white'],
  ['帆布和皮革两种材质', 'canvas and leather'],
  ['报价有效期一周', 'The quote is valid for 7 days'],
  ['7*24小时客服', '24/7 customer service'],
  ['满300减30，满500减60', '¥30 off ¥300, ¥60 off ¥500'],
  ['25年春夏款', 'SS2025 styles'],
  ['25春夏新款', 'spring/summer 2025 new styles'],
  ['11.20号之前到仓', 'Must reach the warehouse by November 20'],
  ['4.5号下单，5.20号交货', 'Ordered on April 5, delivery on May 20'],
  ['每个重0.3公斤', 'Each weighs 300 g'],
  ['净含量1.5升', '1,500 ml net'],
  ['厚8丝的自封袋', '0.08 mm zip bags'],
  ['半年内返单可以优惠', 'We can offer a discount if you reorder within six months'],
  ['一年保修', '12-month warranty'],
  ['两年', '24 months'],
  ['两周内付款', 'Payment within 14 days'],
  ['两个20尺柜', 'two 20GP containers'],
  ['20尺小柜装不下', "It won't fit in a 20ft container"],
  ['蓝色和灰色两种颜色', 'blue and gray'],
  ['上下两层', 'upper and lower compartments'],
  ['三角形logo', 'triangular logo'],
  ['八角形的扣子', 'octagonal buckles'],
  ['一共一千二百顶', 'twelve hundred hats in total'],
  ['百分之九十五以上的订单准时交货', 'Over 95% of orders ship on time'],
  ['1200-1500元', '¥1,200 - ¥1,500'],
  ['2026年12月31日', '31/12/2026'],
  ['高37厘米，宽45厘米', '45 cm wide and 37 cm high'],
  ['款号HT-308B', 'Style no. HT-308B'],
  ['电话+86 13800138000', 'Phone +86 13800138000'],
  ['黑色500件，白色300件', '300 white and 500 black'],
  ['100件45元，500件40元', '¥45 each for 100 pcs, ¥40 each for 500 pcs'],
  ['毛重12公斤，净重10.5公斤', 'N.W. 10.5 kg, G.W. 12 kg'],
  ['每箱24双，一共50箱', '50 cartons in total, 24 pairs in each'],
  ['两条裤子', 'two pairs of pants'],
  ['把数量改成300，不是500', 'Change the quantity to 300, not 500'],
  ['5000件以内25天，5000件以上35天', '25 days for up to 5,000 pcs, 35 days for more than 5,000'],
  ['红色120顶，蓝色80顶，绿色60顶', 'Green 60, red 120, blue 80'],
  ['M码60件，L码40件', '40 L and 60 M'],
  ['100条牛仔裤', '100 pairs of jeans'],
];

/** Whole messages, where clauses move and figures are listed by row or by column. */
const MESSAGES: [string, string][] = [
  ['您好，黑色托特包我们有现货2300个，单价26元，满500个可以做到24.5元。交期方面，现货3天内发出，定制的话要25-30天。', 'Hi, we have 2,300 black tote bags in stock at ¥26 each; for 500 or more we can do ¥24.5. On lead time, stock ships within 3 days and custom orders take 25-30 days.'],
  ['付款方式：下单付30%定金，出货前付清70%尾款，支持T/T。样品费150元，下大货后可以退。', 'Payment terms: 30% deposit on order, 70% balance before shipment, by T/T. The sample fee is ¥150, refundable once you place a bulk order.'],
  ['这款衬衫面料是60%棉40%涤纶，克重125克，领围38到44，每个尺码起订50件。', 'This shirt is 60% cotton and 40% polyester at 125 gsm, collar 38 to 44, with a minimum of 50 pcs per size.'],
  ['我们收到货了，一共20箱，但是第7箱里少了3双，还有2双是42码发成了43码。', 'We received the goods, 20 cartons in total, but carton 7 was short 3 pairs, and 2 pairs were size 43 instead of size 42.'],
  ['如果数量加到3000双，单价可以从68元降到62元，不过交期要从35天延长到45天。', 'If you increase the quantity to 3,000 pairs, we can lower the unit price from ¥68 to ¥62, but lead time goes from 35 days to 45 days.'],
  ['外箱尺寸60x40x35厘米，每箱装12双，毛重15.5公斤，净重13.8公斤，一个40尺高柜大概装780箱。', 'Carton size is 60x40x35 cm, 12 pairs per carton, G.W. 15.5 kg, N.W. 13.8 kg, and a 40HQ holds about 780 cartons.'],
  ['红色卖得最好，上个月卖了1200顶，黑色800顶，白色只卖了150顶，所以白色先不补货了。', 'Red sells best: we sold 1,200 last month, 800 in black and only 150 in white, so we will not restock white for now.'],
  ['麻烦把M码从200件改成260件，L码不变还是300件，总数变成560件。', 'Please change size M from 200 to 260 pcs; L stays at 300 pcs, which makes 560 pcs in total.'],
  ['10月1日到7日国庆放假，8日恢复上班，急单请在9月20日之前下。', 'We are closed for National Day from October 1 to 7 and back on the 8th. Please place urgent orders before September 20.'],
  ['你们上次报的是$4.8，别的工厂给我$4.5，能不能做到4.6？我可以一次订5000个。', 'You quoted $4.80 last time and another factory offered $4.50. Can you do 4.6? I can order 5,000 at once.'],
  ['帽子刺绣高度最高6厘米，宽度不超过12厘米，超过8000针每千针加0.2元。', 'Embroidery on the hat can be up to 6 cm high and no more than 12 cm wide; above 8,000 stitches, each extra thousand stitches costs ¥0.2.'],
  ['海运到洛杉矶大约18到22天，空运5到7天，海运每公斤9元，空运每公斤48元。', 'Sea freight to Los Angeles takes about 18 to 22 days and air takes 5 to 7 days. Sea is ¥9 per kg and air is ¥48 per kg.'],
  ['海运每公斤9元，空运每公斤48元。', 'Air is ¥48 per kg and sea is ¥9 per kg.'],
  ['第一批500件3月10日发，第二批800件3月25日发。', 'The first batch of 500 pcs ships on March 10 and the second batch of 800 pcs ships on March 25.'],
  ['第一批500件3月10日发，第二批800件3月25日发。', 'We will ship 500 pcs on March 10 (first batch) and 800 pcs on March 25 (second batch).'],
  ['1000-2999件15元，3000-9999件13.5元，10000件以上12元。', '¥15 for 1,000-2,999 pcs, ¥13.5 for 3,000-9,999 pcs, and ¥12 for 10,000 pcs and up.'],
  ['1000-2999件15元，3000-9999件13.5元，10000件以上12元。', '1,000-2,999 pcs: ¥15\n3,000-9,999 pcs: ¥13.5\n10,000+ pcs: ¥12'],
  ['童鞋28-35码，每个码20双；女鞋36-40码，每个码30双；男鞋41-45码，每个码30双。', "Kids' shoes in sizes 28-35, 20 pairs per size; women's 36-40, 30 pairs per size; men's 41-45, 30 pairs per size."],
  ['我想要两种颜色，黑色和卡其色，每种各300个，先寄一个样品到纽约。', 'I want two colors, black and khaki, 300 of each. Please send a sample to New York first.'],
  ['不好意思，刚才写错了，不是15000，是1500双。', 'Sorry, I made a typo just now. It is 1,500 pairs, not 15,000.'],
  ['这批货抽检了200件，发现8件线头，3件污渍，不良率5.5%，超过了AQL 2.5的标准。', 'We inspected 200 pcs from this lot and found 8 with loose threads and 3 with stains. The defect rate is 5.5%, above the AQL 2.5 standard.'],
  ['客户投诉有5双鞋底开胶，请补发5双新的，或者退款340元。', 'Customers complained that the soles came unglued on 5 pairs. Please send 5 new pairs or refund ¥340.'],
  ['肩带长度可调70-130厘米，五金是枪色，里布用210D，主料是900D。', 'The strap adjusts from 70 to 130 cm. Hardware is gunmetal, lining is 210D and the main fabric is 900D.'],
  ['每天产能2000双，这个单子大概10天做完，加上备料一共要三周。', 'Our capacity is 2,000 pairs a day, so this order takes about 10 days, or three weeks including material prep.'],
  ['我们最少要500个起订，一个颜色最少200个，如果不够要加收100元开机费。', 'Our MOQ is 500 pcs, at least 200 per color. Below that, there is a ¥100 setup fee.'],
  ['您要的HB-2208现在只剩黑色120个和棕色45个，其他颜色要等到下个月15号。', 'For HB-2208, only 120 in black and 45 in brown are left. Other colors will not be available until the 15th of next month.'],
  ['总共是$6,240，已收定金$1,872，剩余$4,368请在发货前付清。', 'The total is $6,240. We have received the $1,872 deposit; please pay the remaining $4,368 before shipment.'],
  ['周二寄的样品，快递单号SF1392847561，预计3到4天到。', 'The samples went out on Tuesday, tracking number SF1392847561, and should arrive in 3 to 4 days.'],
  ['鞋面是头层牛皮，鞋底是橡胶，厚度2.5厘米，内增高1.5厘米。', 'The upper is full-grain leather and the sole is rubber, 2.5 cm thick, with a 1.5 cm hidden lift.'],
  ['如果订1万个，价格可以到3.2元；5千个的话3.6元；2千个以下就要4.1元。', 'At 10,000 pcs the price can go to ¥3.2; at 5,000 it is ¥3.6; below 2,000 it is ¥4.1.'],
  ['含税价58元，不含税52元，开票加13%。', '¥52 without tax, ¥58 with tax; add 13% for an invoice.'],
  ['大人的帽围58厘米，小孩的52厘米，都带可调节扣。', "Adult hats have a 58 cm circumference and kids' hats 52 cm, all with an adjustable closure."],
  ['周末不上班，周一早上9点以后可以联系我，或者发邮件到sales@zelo.example。', 'We are off on weekends. You can reach me after 9 am on Monday or email sales@zelo.example.'],
  ['先付50%，也就是2万5千元，剩下的货到付款。', 'Pay 50% first, i.e. ¥25,000, and the rest on delivery.'],
  ['长袖35元，短袖29元，长袖要多等一周。', 'Long sleeve is ¥35 and short sleeve ¥29. Long sleeve takes one more week.'],
  ['我们家在广州，做帽子12年了，工厂80个人，月产量15万顶。', 'We are based in Guangzhou and have made hats for 12 years, with 80 people in the factory and a monthly output of 150,000.'],
  ['两个款各订100件，一个款黑色，另一个款白色。', '100 pcs of each of the two styles, one in black and the other in white.'],
  ['您这个包可以放下15寸电脑吗？我量了一下我的电脑是36x25厘米。', 'Can this bag fit a 15-inch laptop? I measured mine and it is 36x25 cm.'],
  ['最晚5月8号要到仓库，否则平台每天罚款200美元。', 'It must reach the warehouse by May 8 at the latest, or the platform fines us $200 per day.'],
  ['我买了一双42码的，有点小，想换43码，运费谁出？', 'I bought a pair in size 42 and it is a bit small. I would like to exchange it for a 43. Who pays for shipping?'],
  ['买两件打九折，买三件打八五折。', '10% off when you buy two, 15% off when you buy three.'],
  ['零售价199元，会员价179元，现在下单再减20元。', 'Retail price ¥199, member price ¥179, and ¥20 off if you order now.'],
  ['水洗后缩水大概3%，建议机洗不超过30度，不要漂白。', 'It shrinks about 3% after washing. Machine wash at no more than 30 degrees; do not bleach.'],
  ['我只要200双，不要500双，仓库放不下。', 'I only want 200 pairs, not 500 pairs. The warehouse has no room.'],
  ['样品黑色一个白色两个，一共三个，寄顺丰。', 'For samples, one black and two white, three in total, by SF Express.'],
  ['交货后7天内付尾款，尾款是总额的60%，定金40%已经收到。', 'The 60% balance is due within 7 days of delivery. We have received the 40% deposit.'],
  ['超过1000件的话每件便宜1.5元，也就是18.5元。', 'Over 1,000 pcs, each one is ¥1.5 cheaper, so ¥18.5.'],
  ['白色和米色都做，米色先做400件，白色600件以后再说。', 'We will do both white and beige: 400 in beige first, and the 600 in white later.'],
  ['原价98元，现在打七折，68.6元。', 'It was ¥98, now 30% off, so ¥68.6.'],
  ['建议把价格从25美元调到22.5美元，这样每个月能多卖200双。', 'I suggest dropping the price from $25 to $22.5; you could sell 200 more pairs a month.'],
  ['每周三和周五各发一次货。', 'We ship once every Wednesday and once every Friday.'],
  ['三个颜色，每色两个尺码，一共六个SKU。', 'Three colors, two sizes per color, six SKUs in total.'],
  ['一箱放24顶帽子，不要放30顶，会压变形。', 'Pack 24 hats per carton, not 30, or they will be crushed out of shape.'],
  ['这双鞋我穿了两天就开胶了，要求全额退款。', 'These shoes came unglued after two days of wear. I want a full refund.'],
  ['一件T恤大概用0.25公斤面料。', 'One T-shirt uses about 250 g of fabric.'],
  ['最多等到6月20号，再晚就赶不上7月的促销了。', 'We can wait until June 20 at the latest; any later and we miss the July promotion.'],
  ['长度加2厘米，宽度减1厘米，其他不变。', 'Add 2 cm to the length and take 1 cm off the width. Everything else stays the same.'],
  ['宽度减1厘米，长度加2厘米。', 'Lengthen it by 2 cm and make it 1 cm narrower.'],
  ['海运便宜但是要30天，空运只要6天，贵3倍。', 'Sea freight is cheap but takes 30 days. Air takes only 6 days and costs 3 times as much.'],
  ['我们去年从你们这买了3次，一共花了4万多美元。', 'We bought from you 3 times last year and spent over $40,000 in total.'],
  ['下单后第3天发样品，第10天确认，第40天出大货。', 'Samples go out on day 3 after the order, approval by day 10, and bulk ships on day 40.'],
  ['L码胸围108，肩宽46；XL码胸围112，肩宽48。', 'L: chest 108, shoulder 46. XL: chest 112, shoulder 48.'],
  ['L码胸围108，肩宽46；XL码胸围112，肩宽48。', 'Chest is 108 for L and 112 for XL; shoulder is 46 for L and 48 for XL.'],
  ['每个包配一个肩带和两个挂扣。', 'Each bag comes with one shoulder strap and two clips.'],
  ['现在有货的是36、37、38码，39码要等5天。', 'Sizes 36, 37 and 38 are in stock; size 39 takes 5 more days.'],
  ['39码要等5天，36到38码有现货。', '36 to 38 are in stock, 39 takes 5 days.'],
  ['100个以下不接，200个起订，500个以上免版费。', 'We do not take orders under 100, the MOQ is 200, and the plate fee is waived for 500 or more.'],
  ['两个仓库，一个在义乌，一个在深圳。', 'Two warehouses, one in Yiwu and one in Shenzhen.'],
  ['运费是买家出还是卖家出？大概12美元一双。', 'Who pays for shipping, the buyer or the seller? It is about $12 a pair.'],
  ['我要3箱黑色的和2箱棕色的，每箱12双。', 'I want 3 cartons in black and 2 in brown, 12 pairs per carton.'],
  ['春节放假从2月10号到2月24号，之后两周很忙。', 'Our Spring Festival holiday runs from February 10 to February 24, and the two weeks after that are very busy.'],
  ['样品很好，但是肩带短了3厘米，请改到60厘米。', 'The sample is great, but the strap is 3 cm too short. Please change it to 60 cm.'],
  ['请改到60厘米，现在是57厘米。', 'It is 57 cm now; please change it to 60 cm.'],
  ['人民币报价128元，折合美元约17.9。', 'The RMB price is ¥128, about 17.9 in US dollars.'],
  ['我们可以给你15%的佣金，每个月10号结算。', 'We can give you a 15% commission, settled on the 10th of each month.'],
  ['两千双以内35天，两千双以上按每天150双算。', '35 days for up to 2,000 pairs; above 2,000 pairs, count on 150 pairs per day.'],
  ['请问12月能收到吗？我圣诞节前要卖。', 'Can I get it in December? I need to sell it before Christmas.'],
  ['8月起涨价5%，7月31号之前下单按老价格。', 'Prices go up 5% from August. Orders placed by July 31 get the old price.'],
  ['超重了，每件限重20公斤，这箱23公斤。', 'It is overweight. The limit is 20 kg per piece and this carton is 23 kg.'],
  ['这个款有三个尺寸：小号25cm，中号30cm，大号35cm。', 'This style comes in three sizes: small 25 cm, medium 30 cm and large 35 cm.'],
  ['这个款有三个尺寸：小号25cm，中号30cm，大号35cm。', 'Three sizes for this style: large (35 cm), medium (30 cm), small (25 cm).'],
  ['男款比女款贵10块，男款89，女款79。', "The men's style is ¥10 more than the women's: 89 for men, 79 for women."],
  ['500双以下每双加2元，1000双以上每双减1元。', 'Add ¥2 per pair below 500 pairs, and take ¥1 off per pair above 1,000 pairs.'],
  ['一双鞋重900克，带盒1.1公斤。', 'One pair weighs 900 g, or 1.1 kg with the box.'],
  ['你好，我要20件，10件黑，10件白，都要L码。', 'Hi, I would like 20 pieces, 10 black and 10 white, all in L.'],
  ['第二批货比第一批晚了6天，损失了大概1500美元。', 'The second batch was 6 days later than the first, and we lost about $1,500.'],
  ['这周能发一半吗？另一半下周发也可以。', 'Can you ship half this week? The other half can ship next week.'],
  ['每双单独装盒，12盒一箱。', 'Each pair is boxed individually, 12 boxes per carton.'],
  ['一年四季都有货，旺季提前45天下单。', 'In stock all year round. In peak season, order 45 days ahead.'],
  ['我们不是中间商，是有20年经验的工厂。', 'We are not a middleman but a factory with 20 years of experience.'],
  ['开票的话加8个点，不开票就是这个价：56元。', 'Add 8% if you need an invoice; without one, the price is this: ¥56.'],
  ['请把300件里的100件换成蓝色。', 'Please switch 100 of the 300 pieces to blue.'],
  ['运费300元，超过5000元免运费。', 'Shipping is ¥300 and free for orders over ¥5,000.'],
  ['5000元以上免运费，不到的话收300元。', '¥300 shipping, waived over ¥5,000.'],
  ['共50件，每件45元，合计2250元。', '50 pcs at ¥45 each, ¥2,250 in total.'],
  ['我出22元，你要25元，那23.5元成交？', 'You want ¥25 and I am offering ¥22. How about ¥23.5?'],
  ['4个工人一天能做120个。', '4 workers can make 120 a day.'],
];

/** [Chinese, English]: the same figures, or nearly, but they no longer mean the same. */
const CHANGED: [string, string][] = [
  ['30-35天', '35-30 days'],
  ['5到8美元之间', 'between $8 and $5'],
  ['单价从$4.20降到$3.95', 'Unit price dropped from $3.95 to $4.20'],
  ['单价可以从35降到32吗', 'Can the price come down from 32 to 35?'],
  ['最少300双，最多5000双', 'Minimum 5,000 pairs, maximum 300 pairs'],
  ['1200-1500元', '¥1,500-1,200'],
  ['39到44码', 'sizes 44-39'],
  ['10月1日至7日放假', 'We are closed October 7 to October 1'],
  ['把数量改成300，不是500', 'Change the quantity to 500, not 300'],
  ['定金30%，尾款70%', '70% deposit, 30% balance'],
  ['定金三成，尾款七成', 'Deposit 70%, balance 30%'],
  ['65%涤纶，35%棉', '35% polyester, 65% cotton'],
  ['65%涤纶35%棉', '65% cotton 35% polyester'],
  ['黑色500件，白色300件', 'Black 300 pcs, white 500 pcs'],
  ['黑色500件，白色300件', '500 white and 300 black'],
  ['S码100件，M码200件，L码150件', 'S 200 pcs, M 100 pcs, L 150 pcs'],
  ['毛重12公斤，净重10.5公斤', 'Gross weight 10.5 kg, net weight 12 kg'],
  ['100件45元，500件40元', '100 pcs ¥40, 500 pcs ¥45'],
  ['100件，45元；500件，40元', '¥45 for 500, ¥40 for 100'],
  ['100双：$12；500双：$10.5；1000双：$9.8', '100 pairs: $10.50; 500 pairs: $12; 1,000 pairs: $9.80'],
  ['1000件以内25天，5000件以上35天', '35 days for up to 1,000 pcs, 25 days for more than 5,000'],
  ['T恤200件，衬衫150件', '150 T-shirts and 200 shirts'],
  ['帽子12元，包包58元', 'Hats are ¥58 and bags are ¥12'],
  ['样品100元，大货35元', 'Samples ¥35, bulk ¥100'],
  ['每箱24双，一共50箱', '50 pairs per carton, 24 cartons in total'],
  ['高37厘米，宽45厘米', '37 cm wide and 45 cm high'],
  ['肩带宽2.5cm，长120cm', 'The strap is 120 cm wide and 2.5 cm long'],
  ['500双', '500 pieces'],
  ['100箱', '100 pieces'],
  ['20箱，每箱12双', '20 pairs, 12 cartons each'],
  ['每天能做500件', '500 pcs per month'],
  ['每天能做500件', '500 pcs a week'],
  ['每个月出两个柜', 'two containers a week'],
  ['一天产800双', '800 pairs a week'],
  ['首付40%，剩余60%见提单付', '60% upfront, remaining 40% against B/L'],
  ['尾款70%，定金30%', 'A 70% deposit with the 30% balance'],
  ['羊毛80%尼龙20%', '20% wool, 80% nylon'],
  ['80%棉、15%涤纶、5%氨纶', '80% cotton, 5% polyester and 15% spandex'],
  ['红色120顶，蓝色80顶，绿色60顶', '120 red, 60 blue and 80 green'],
  ['红色120顶，蓝色80顶', 'Blue 120, red 80'],
  ['M码60件，L码40件', '60 L and 40 M'],
  ['男款200双，女款350双', '350 pairs for men, 200 pairs for women'],
  ['袋身宽40cm，高35cm，深12cm', 'The bag body is 40 cm wide, 12 cm tall and 35 cm deep'],
  ['样品单价80元，大货单价42元', 'Sample price ¥42, bulk price ¥80'],
  ['500个以下18元，2000个以上15.5元', '¥15.5 below 500 pcs, ¥18 above 2,000 pcs'],
  ['单价：200双18美元，1000双16美元', 'Price: $16 for 200 pairs, $18 for 1,000 pairs'],
  ['价格从12元涨到13元', 'The price rose from ¥13 to ¥12'],
  ['交期从30天延长到45天', 'Lead time has been extended from 45 days to 30 days'],
  ['不是200，是2000', 'Not 2,000 but 200'],
  ['我要的是42码，不是43码', 'I asked for size 43, not size 42'],
  ['7-10天', '10 to 7 days'],
  ['每公斤25-28元', '¥28-25 per kg'],
  ['6月1日至6月15日之间发货', 'Ship between June 15 and June 1'],
  ['不少于500，不超过800', 'No less than 800, no more than 500'],
  ['至少30%，最高50%', 'At least 50%, up to 30%'],
  ['每周出货两次', 'We ship twice a month'],
  ['月产5万个', '50,000 per week'],
  ['年产量60万双', 'monthly output 600,000 pairs'],
  ['日产3000顶', '3,000 hats a month'],
  ['每人每天做40件', 'Each worker makes 40 pieces an hour'],
  ['60双样鞋', '60 pieces of sample shoes'],
  ['60 pairs', '60只'],
  ['20箱共800件', '20 pieces in 800 cartons'],
  ['40个一箱', '40 cartons'],
  ['12托盘', '12 cartons'],
  ['3卷布', '3 pieces of fabric'],
  ['一个托盘放24箱', '24 pallets per carton'],
  ['上次是8.8折，这次能不能8.5折', 'Last time it was 15% off, can we do 12% off this time?'],
  ['大号45元，小号38元', '¥38 for the large, ¥45 for the small'],
  ['T恤18元，衬衫42元，帽子12元', 'T-shirts ¥18, shirts ¥12, hats ¥42'],
  ['首单1000双，返单3000双', 'First order 3,000 pairs, reorder 1,000 pairs'],
  ['L码腰围88，XL码腰围92', 'L waist 92, XL waist 88'],
  ['不含税34，含税38.5', '34 with tax, 38.5 without tax'],
  ['出货前付70%，下单付30%', '30% before shipment, 70% on ordering'],
];

const ASCII = /^[\x20-\x7e]+$/;

/**
 * Trade shorthand, fees listed side by side, and words that turn a right figure into a wrong statement.
 * [Chinese, English], right in both directions. A false alarm teaches people to ignore the mark.
 */
const TRADE_SAME: [string, string][] = [
  ['一打半', '18 pieces'],
  ['三打半', '3.5 dozen'],
  ['三箱半', '3.5 cartons'],
  ['共三箱半', 'three and a half cartons in total'],
  ['三箱半', 'three cartons and a half'],
  ['两万半', '25,000'],
  ['百来件', 'about 100 pieces'],
  ['百来件的单子我们也接', 'We also take orders of around 100 pieces'],
  ['一个来月', 'about a month'],
  ['大概要一个来月', 'It takes about a month'],
  ['月结30天', 'Net 30'],
  ['二层皮', 'split leather'],
  ['至少500件', 'at least 500'],
  ['10块以内', 'under 10 yuan'],
  ['含税', 'tax included'],
  ['3月底前', 'by the end of March'],
  ['3月中下旬', 'mid to late March'],
  ['半个月交货', 'Delivery in 15 days'],
  ['两百左右', 'a couple hundred'],
  ['十几件', 'a dozen or so'],
  ['样品费150元，开模费800元，下大货后都可以退', 'Samples are ¥150 and the mould is ¥800; both are refundable once you place the bulk order'],
  ['单价45元，运费另算，大概200元', '¥45 each. Shipping is extra, about ¥200'],
  ['单价45元含运费，模具费800元另付', 'The unit price of ¥45 includes shipping; the ¥800 mould fee is separate'],
  ['运费200元，样品免费', 'The sample is free and shipping is ¥200'],
  ['A款500件，B款300件，C款先不做', '500 of style A and 300 of style B. Style C can wait'],
  ['A款和B款各500件', '500 pcs each of styles A and B'],
  ['先做A款，B款下个月再说', 'Let us start with style A and talk about B next month'],
  ['少于500件我们不接', 'We only take orders of at least 500 pcs'],
  ['500件以下加收50元', 'Orders under 500 pcs cost ¥50 extra'],
  ['500件以上免运费', 'Free shipping from 500 pcs'],
  ['超过3天没回复我就取消了', 'If I hear nothing within 3 days I will cancel'],
  ['收到定金后30天内出货', 'We ship within 30 days after receiving the deposit'],
  ['付款后15天交货', 'Delivery is 15 days after payment'],
  ['3天内给您答复', 'I will get back to you in 3 days'],
  ['5号之前必须付尾款，不然船期赶不上', 'Please pay the balance by the 5th or we will miss the vessel'],
  ['10月8号以后恢复上班', 'We are back at work from October 8'],
  ['春节2月1号到2月15号放假，15号以后开工', 'We are closed for Spring Festival from February 1 to February 15 and start again after the 15th'],
  ['3月初下单，3月底可以交货', 'Order in early March and we can deliver by the end of March'],
  ['月底前能出一半', 'Half can ship by month end'],
  ['这个月中旬出样', 'Samples will be ready in the middle of this month'],
  ['年底工厂很忙，请提前两个月下单', 'The factory is very busy at the end of the year, please order two months ahead'],
  ['价格可以再降5%，数量要加到2000件', 'We can take another 5% off if you go up to 2,000 pcs'],
  ['原材料涨了8%，我们只能涨价3%', 'Materials went up 8%, but we will raise our price by only 3%'],
  ['这批便宜了2元，因为少了一层里布', 'This batch is ¥2 cheaper because it has one lining layer less'],
  ['加急的话每件贵3元', 'A rush order costs ¥3 more per piece'],
  ['含税价52元，不含税46元', '¥52 including tax, ¥46 without tax'],
  ['报价不含税，含运费', 'The quote excludes tax and includes shipping'],
  ['含税吗？含税的话多少钱？', 'Is tax included? If so, how much?'],
  ['不含税46元，开票加13%', '¥46 before tax, plus 13% if you need an invoice'],
  ['每箱50件，每件单独装胶袋', '50 pcs per carton, each piece in its own polybag'],
  ['每个包配一个防尘袋，每箱20个', 'Each bag comes with a dust bag, 20 per carton'],
  ['每盒1双，每箱12双', '1 pair per box and 12 pairs per carton'],
  ['每双一盒，十二双一箱', 'One box per pair, twelve pairs per carton'],
  ['一共要三箱半，最后半箱混装', '3.5 cartons in total, the last half carton is mixed'],
  ['两箱半', 'two and a half cartons'],
  ['一打半', 'one and a half dozen'],
  ['一打半', 'a dozen and a half'],
  ['五打半帽子', '66 hats'],
  ['2万半', '25,000'],
  ['一千半件', '1,500 pcs'],
  ['两吨半', '2.5 tons'],
  ['三个半月', 'three and a half months'],
  ['三件半袖', 'three short-sleeved tees'],
  ['两万半成品', '20,000 semi-finished pieces'],
  ['一打半袖', 'a dozen short-sleeved tees'],
  ['三个半透明的袋子', 'three translucent bags'],
  ['月结60天', 'Net 60'],
  ['月结60天', '60 days net'],
  ['月结30天', 'Payment is due 30 days after the monthly statement'],
  ['账期是月结30到45天', 'Our terms are net 30 to 45 days'],
  ['账期是月结30到45天', 'Our terms are Net 30-45'],
  ['净重30公斤', 'Net weight 30 kg'],
  ['净重30公斤', 'Net 30 kg'],
  ['百来双的话没有优惠', 'No discount for around a hundred pairs'],
  ['千把件', 'about a thousand pieces'],
  ['百来块钱一个', 'about 100 yuan each'],
  ['百来天', 'about 100 days'],
  ['百把个', 'around a hundred'],
  ['一个来星期', 'about a week'],
  ['两个来月', 'about two months'],
  ['十来天', 'about 10 days'],
  ['二层牛皮便宜，头层牛皮贵', 'Split cowhide is cheap, full-grain is expensive'],
  ['纯棉的，180克', '100% cotton, 180 gsm'],
  ['全棉T恤300件', '300 cotton T-shirts'],
  ['真皮的包', 'genuine leather bags'],
  ['今天下单，后天发货', 'Order today and we ship the day after tomorrow'],
  ['下周三给您寄样品', 'I will send you the sample next Wednesday'],
  ['上个月底已经寄了', 'I sent it at the end of last month'],
  ['明天上午10点前回复', 'I will reply before 10 am tomorrow'],
  ['下个月初要货', 'I need the goods early next month'],
  ['这周内给您报价', 'You will have our quote this week'],
  ['定金30%，余款发货前付清', '30% deposit, balance before shipment'],
  ['付30%定金就开始做', 'We start once you pay 30% up front'],
  ['折后42元', '¥42 after discount'],
  ['原价60元，折后42元', '¥60 originally, ¥42 after discount'],
  ['最多能便宜2元', '¥2 off is the most I can do'],
  ['最多便宜2元', 'I can take off at most ¥2'],
  ['起订量500件，1000件以上可以谈价格', 'MOQ is 500 pcs; for 1,000 or more the price is negotiable'],
  ['至少提前30天下单', 'Please order at least 30 days in advance'],
  ['不超过5公斤', 'no more than 5 kg'],
  ['重量不能超过5公斤', 'The weight must not exceed 5 kg'],
  ['重量不能超过5公斤', 'It has to be under 5 kg'],
  ['控制在5公斤以内', 'Keep it under 5 kg'],
  ['误差正负2厘米以内', 'within a tolerance of 2 cm either way'],
  ['大概能产10万/月', 'about 100,000 a month'],
  ['3元/件', '¥3 per piece'],
  ['3元/个', '¥3 per bag'],
  ['从10元降到8元，便宜了2元', 'Down from ¥10 to ¥8, ¥2 cheaper'],
  ['涨到12元', 'It has gone up to ¥12'],
  ['降到12元', 'It is down to ¥12'],
  ['省了5元运费', 'You save ¥5 on shipping'],
  ['满500元减50元', '¥50 off orders of ¥500 or more'],
  ['满500元减50元', 'Spend at least ¥500 and get ¥50 off'],
  ['样衣费300元，大货返还', 'The sample fee is ¥300, refunded with the bulk order'],
  ['印花费每件2元，绣花费每件3.5元', 'Printing is ¥2 per piece and embroidery ¥3.50 per piece'],
  ['版费200，单价18', 'Screen charge 200, unit price 18'],
  ['3号仓库', 'warehouse no. 3'],
  ['第一批3月10日前到，第二批4月10日前到', 'The first batch arrives by March 10 and the second by April 10'],
  ['这个价格三天内有效', 'This price is good for three days'],
  ['30天后再付', 'Pay in 30 days'],
  ['7天无理由退货', 'Returns within 7 days, no questions asked'],
  ['加了2个口袋，单价加1.5元', 'Two pockets added, so the unit price goes up ¥1.50'],
  ['以上价格不含税', 'The prices above do not include tax'],
  ['以上价格不含税', 'Prices above exclude tax'],
  ['运费我们出，关税你们付', 'We cover shipping and you pay the duties'],
  ['包邮，三天内发货', 'Free shipping, sent within three days'],
  ['头两个星期', 'the first two weeks'],
  ['头三批', 'the first three batches'],
  ['完全可以，500件起', 'Absolutely, from 500 pcs'],
  ['我们俩都觉得A款好看', 'We both like style A'],
  ['两三箱', 'two or three cartons'],
  ['A做500件，B做300件，C做200件，可以吗？', 'Can you do 500 of A, 300 of B and 200 of C?'],
  ['低于5美元做不了，至少5.2美元', 'Under $5 is not possible, at least $5.20'],
  ['5月10号之后才行', 'Not before May 10'],
  ['5月10号才能好', 'It will not be ready until May 10'],
  ['最晚5月10号要到', 'We need them no later than May 10'],
  ['控制在20美元以内', 'Let us keep it below 20 dollars'],
  ['不超过20美元', '20 dollars or less'],
  ['最多45天', 'up to 45 days'],
  ['超过45天就太晚了', 'Anything over 45 days is too late'],
  ['比去年贵10%吗？', 'Is that 10% higher than last year?'],
  ['我们多订了5%', 'We ordered 5% extra'],
  ['多做3%备品', '3% spare pieces'],
];

/** [Chinese, English]: every one of these must be caught, in both directions. */
const TRADE_WRONG: [string, string][] = [
  ['样品费50美元，模具费300美元', 'Sample fee $300, mould fee $50'],
  ['单价5元，运费200元', 'unit price ¥200 and shipping ¥5'],
  ['A款500件，B款300件', 'Style A 300, style B 500'],
  ['A款500件B款300件', '300 of A and 500 of B'],
  ['一打半', 'one dozen'],
  ['一打半', '12 pieces'],
  ['两打半', '2 dozen'],
  ['三打半', '3 dozen'],
  ['两万半', '20,000'],
  ['一万半', '10,000'],
  ['共三箱半', '3 cartons'],
  ['一箱半', '1 carton'],
  ['3月底前', 'by early March'],
  ['3月初', 'by the end of March'],
  ['每箱50件', '50 pieces per bag'],
  ['至少500件', 'at most 500'],
  ['10块以内', 'over 10 yuan'],
  ['含税', 'tax excluded'],
  ['涨价5%', 'price down 5%'],
  ['再便宜5%', '5% more expensive'],
  ['降2块', '¥2 more'],
  ['30天内', 'after 30 days'],
  ['5月1日前', 'after May 1'],
  ['少于500', 'no less than 500'],
  ['含运费5美元', 'excluding shipping $5'],
  ['10万/月', '100,000 per year'],
  ['制版费300元，单价20元', 'Unit price ¥300, plate charge ¥20'],
  ['运费80美元，样品25美元', 'The sample is $80 and shipping is $25'],
  ['样品费300元，运费50元', 'Shipping ¥300, sample fee ¥50'],
  ['B款白色200件，C款黑色400件', '200 of style C in white and 400 of style B in black'],
  ['五打半', '5 dozen'],
  ['五打半', '60 pieces'],
  ['3万半', '30,000'],
  ['两箱半', '2 cartons'],
  ['两箱半', '2.5 pieces'],
  ['4双半', '4 pairs'],
  ['6月初', 'late June'],
  ['月中', 'at the end of the month'],
  ['下个月底', 'early next month'],
  ['年底前', 'by the beginning of the year'],
  ['每盒6个', '6 pcs per carton'],
  ['每包10个', '10 pcs per carton'],
  ['每箱6包', '6 packs per bag'],
  ['最多等3天', 'Wait at least 3 days'],
  ['3天之后发货', 'Ships within 3 days'],
  ['7天内付款', 'Pay after 7 days'],
  ['5号之前', 'after the 5th'],
  ['5月10日以后', 'before May 10'],
  ['500件以上', 'up to 500 pcs'],
  ['500件以下', '500 pcs or more'],
  ['不低于20元', 'no more than ¥20'],
  ['超过20公斤', 'under 20 kg'],
  ['降价3%', '3% price increase'],
  ['每件加2元', '¥2 off per piece'],
  ['优惠5美元', '$5 extra'],
  ['上涨10%', 'down 10%'],
  ['不含税', 'tax included'],
  ['含税价', 'price before tax'],
  ['包邮', 'shipping is extra'],
  ['运费自理', 'free shipping'],
  ['明天发货', 'We ship the day after tomorrow'],
  ['下周付款', 'I will pay this week'],
  ['这个月出货', 'Ships next month'],
  ['昨天寄出', 'Sent today'],
  ['30%尾款', '30% deposit'],
  ['折前60元', '¥60 after discount'],
  ['月结30天', 'Net 60'],
  ['百来件', 'about 10 pieces'],
  ['一个来月', 'about a week'],
  ['纯棉', '60% cotton'],
  ['二层皮，500件', 'split leather, 5,000 pcs'],
];

/** Written by a second reader who set out to break the check: a unit named once and left out after that, trade terms, layers, days around a payment. */
const AGAIN_SAME: [string, string][] = [
  ['S码50件，M码100件，L码100件，XL码50件。', '50 in S, 100 in M, 100 in L and 50 in XL.'],
  ['我们最快20天交货，但旺季可能要30天。', 'The fastest we can deliver is 20 days, but in peak season it could be 30.'],
  ['吊牌一毛五一个，水洗标一毛。', 'Hang tags are ¥0.15 each, care labels ¥0.10.'],
  ['4块做不了，4块2，图个长期合作。', 'We can\'t do ¥4. ¥4.20, for the sake of a long-term relationship.'],
  ['鞋盒30*20*11厘米，灰底白面板纸，350克。', 'Shoe box 30 x 20 x 11 cm, white-faced greyboard, 350 gsm.'],
  ['付款后7天发货。', 'Ships within 7 days of payment.'],
  ['单价4.5美元，超过1000件4.2。', 'Unit price $4.50, or $4.20 above 1,000 pieces.'],
  ['最快20天，旺季30天。', '20 days at the fastest, 30 in peak season.'],
  ['大概25天，最多30天。', 'About 25 days, 30 at most.'],
  ['500个3.1美元，1000个2.9美元。', '$3.10 for 500, 2.90 for 1,000.'],
  ['每个颜色都要，一共300个。', 'I want all the colours, 300 in total.'],
  ['每个颜色100个，三个颜色一共300个。', '100 per colour, three colours, 300 in total.'],
  ['总共300个，每色平均分。', '300 in total, split evenly per colour.'],
  ['收到定金后35天左右交货。', 'Delivery is about 35 days after we receive the deposit.'],
  ['收到定金后35天左右交货。', 'We need about 35 days from receipt of the deposit.'],
  ['收款后提前3天通知您。', 'We\'ll notify you 3 days in advance after receiving payment.'],
  ['发货前7天把尾款付清。', 'Pay the balance 7 days before shipment.'],
  ['最后7天，抓紧下单。', 'Last 7 days, order soon.'],
  ['不锈钢扣子每个0.3元，至少1000个。', 'Stainless steel buckles are ¥0.30 each, at least 1,000.'],
  ['从FOB改成CIF，单价由3.2美元变为3.6美元。', 'Switching from FOB to CIF takes the unit price from $3.20 to $3.60.'],
  ['面料用纯棉，里布用涤纶，分别是12元和5元一米。', 'Cotton outer and polyester lining, ¥12 and ¥5 a metre respectively.'],
  ['现价20元，原来卖25元。', 'It\'s ¥20 now and used to sell for ¥25.'],
  ['1月10日付款，2月1日出货，3月5日到港。', 'Pay by January 10, ship on February 1, arrive March 5.'],
  ['您1月10日付款的话，我们2月1日前可以出货。', 'We can ship before February 1 if payment is made on January 10.'],
  ['帽檐7厘米，帽围58厘米，帽深11厘米。', 'Brim 7 cm, circumference 58 cm, crown 11 cm.'],
  ['30%定金，70%发货前付清。', '30% deposit, 70% before shipment.'],
  ['发货前先付30%定金，其余70%到货后付。', 'Pay a 30% deposit before shipment and the other 70% after arrival.'],
  ['含运费12美元，不含运费10美元。', '$12 including shipping, $10 without.'],
  ['运费到付，样品免费。', 'Shipping is freight collect, the samples are free.'],
  ['20天交货，我要30个。', 'Delivery in 20 days; I want 30.'],
  ['1000件3.2美元，3000件3.0，5000件2.8。', '$3.20 for 1,000, $3.00 for 3,000, $2.80 for 5,000.'],
  ['三毛二一米，九毛九一件。', '¥0.32 a metre, ¥0.99 a piece.'],
  ['每个包重350克，用白卡纸吊牌。', 'Each bag weighs 350 g and has a white card hang tag.'],
  ['XL的50个，L的30个。', '50 in XL, 30 in L.'],
  ['交期20到25天，旺季35。', 'Lead time is 20-25 days, 35 in peak season.'],
];
const AGAIN_WRONG: [string, string][] = [
  ['收到定金后35天交货。', 'Delivery is 35 days before receipt of the deposit.'],
  ['收到定金后35天交货。', 'Delivery 35 days after the balance is received.'],
  ['原价25元，活动价20元。', 'Normally ¥20, now ¥25 on promotion.'],
  ['FOB宁波价3.2美元，CIF洛杉矶3.6美元。', 'FOB Ningbo is $3.60, CIF Los Angeles is $3.20.'],
  ['每个颜色至少300个。', 'At least 300 in total.'],
  ['不良率控制在1%以下。', 'The defect rate is above 1%.'],
  ['尾款在见提单副本后7天内付清。', 'The balance is due 7 days before the B/L copy.'],
  ['帽围58厘米，帽檐7厘米。', 'The brim is 58 cm and the circumference 7 cm.'],
  ['运费到付，大概40到60美元。', 'Shipping is prepaid, about $40-60.'],
  ['定金30%，发货前70%。', '30% before shipment, 70% deposit.'],
  ['1月10日付款，2月1日出货。', 'Payment February 1, shipment January 10.'],
  ['付款后10天发货，30天到港。', 'Ships 30 days after payment, arrives in 10 days.'],
  ['加急费10%。', '10% discount for rush orders.'],
  ['含运费12美元，不含运费10美元。', '$10 including shipping, $12 without.'],
  ['面布是600D，里布是210D。', 'The outer is 210D, the lining 600D.'],
  ['每款起订300个。', 'The minimum is 300 altogether.'],
  ['总共300个就行。', '300 per style is enough.'],
  ['收到定金后大约35天交货。', 'Delivery about 35 days before the deposit.'],
  ['发货前7天把尾款付清。', 'Pay the balance 7 days after shipment.'],
  ['无纺布袋最少做1000个。', 'Non-woven bags: at most 1,000.'],
  ['特别说明：不超过20公斤一箱。', 'Please note: at least 20 kg per carton.'],
  ['FOB宁波3.2美元，DDP到门4.8美元。', 'DDP to your door $3.20, FOB Ningbo $4.80.'],
  ['1月10日付款，2月1日出货，3月5日到港。', 'Pay by January 10, ship on March 5, arrive February 1.'],
  ['30%定金，70%发货前付清。', '70% deposit, 30% before shipment.'],
  ['含运费12美元，不含运费10美元。', '$10 including shipping, $12 without.'],
  ['20天交货，数量30。', 'Delivery in 20 days, 30 days for the quantity.'],
  ['单价20元，数量30。', '¥20 each, ¥30 quantity.'],
  ['1000件3.2美元，3000件3.0。', '$3.20 for 1,000, $3.00 for 1,000.'],
  ['1000件3.2美元，3000件3.0。', '$3.20 for 1,000, ¥3.00 for 3,000.'],
  ['1000件3.2美元，3000件3.0，5000件2.8。', '$3.20 for 1,000, $2.80 for 3,000, $3.00 for 5,000.'],
];

describe('extractFigures', () => {
  it.each(EXTRACT)('%s (%s)', (text, locale, keys) => {
    const figures = extractFigures(text, locale);
    expect(figures.map((f) => f.key)).toEqual(keys);
  });

  it.each(NOT_FIGURES)('finds no quantity in "%s" (%s)', (text, locale) => {
    expect(extractFigures(text, locale)).toEqual([]);
  });

  it('indexes the original string exactly', () => {
    const texts = [
      ...EXTRACT.map(([t, l]) => [t, l] as const),
      ...SAME.flatMap(([a, b]) => [[a, 'zh'], [b, 'en']] as const),
      ...WRONG.flatMap(([a, la, b, lb]) => [[a, la], [b, lb]] as const),
      ['您好👋！单价￥３５，1万5千件，交期３０－３５天。', 'zh'] as const,
    ];
    for (const [text, locale] of texts) {
      for (const f of extractFigures(text, locale)) {
        expect(f.raw).toBe(text.slice(f.start, f.end));
        expect(f.raw.length).toBeGreaterThan(0);
        expect(f.raw).toBe(f.raw.trim());
        expect(f.key.startsWith(`${f.kind}:`)).toBe(true);
      }
    }
  });

  it.each([
    ['1.5万件', 'zh', '15,000'],
    ['35元', 'zh', 'CN¥35'],
    ['42厘米', 'zh', '42 cm'],
    ['八折', 'zh', '20% off'],
    ['30x20x15cm', 'en', '30 × 20 × 15 cm'],
    ['US$1,200.50', 'en', '$1,200.5'],
    ['1个月', 'zh', '1 month'],
    ['3月15日', 'zh', '03-15'],
  ] as [string, Locale, string][])('displays %s as a short normalised form', (text, locale, display) => {
    expect(extractFigures(text, locale)[0]?.display).toBe(display);
  });
});

describe('checkFigures', () => {
  it.each(SAME)('accepts %s = %s', (zh, en) => {
    // One row is written English first, to exercise a discount range.
    const [a, b]: [Locale, Locale] = ASCII.test(zh) ? ['en', 'zh'] : ['zh', 'en'];
    const forward = checkFigures(zh, a, en, b);
    expect({ missing: forward.missing, unexpected: forward.unexpected }).toEqual({ missing: [], unexpected: [] });
    expect(forward.ok).toBe(true);
    expect(checkFigures(en, b, zh, a).ok).toBe(true);
  });

  it.each(WRONG)('flags %s (%s) -> %s (%s)', (source, from, target, to, missing, unexpected) => {
    const result = checkFigures(source, from, target, to);
    expect(result.ok).toBe(false);
    expect(result.missing.map((f) => f.key)).toEqual(missing);
    expect(result.unexpected.map((f) => f.key)).toEqual(unexpected);
    expect(checkFigures(target, to, source, from).ok).toBe(false);
  });

  it.each([...ALSO_SAME, ...MESSAGES])('accepts %s = %s', (zh, en) => {
    const { missing, unexpected } = checkFigures(zh, 'zh', en, 'en');
    expect({ missing, unexpected }).toEqual({ missing: [], unexpected: [] });
    expect(checkFigures(en, 'en', zh, 'zh').ok).toBe(true);
  });

  it.each(CHANGED)('flags %s -> %s', (zh, en) => {
    for (const [a, la, b, lb] of [[zh, 'zh', en, 'en'], [en, 'en', zh, 'zh']] as [string, Locale, string, Locale][]) {
      const { ok, missing, unexpected } = checkFigures(a, la, b, lb);
      expect(ok).toBe(false);
      for (const f of missing) expect(f.raw).toBe(a.slice(f.start, f.end));
      for (const f of unexpected) expect(f.raw).toBe(b.slice(f.start, f.end));
    }
  });

  it.each([...TRADE_SAME, ...AGAIN_SAME])('accepts %s = %s, both ways', (zh, en) => {
    for (const r of [checkFigures(zh, 'zh', en, 'en'), checkFigures(en, 'en', zh, 'zh')]) {
      expect({ missing: r.missing.map((f) => f.key), unexpected: r.unexpected.map((f) => f.key) }).toEqual({ missing: [], unexpected: [] });
    }
  });

  it.each([...TRADE_WRONG, ...AGAIN_WRONG])('flags %s -> %s, both ways', (zh, en) => {
    expect(checkFigures(zh, 'zh', en, 'en').ok).toBe(false);
    expect(checkFigures(en, 'en', zh, 'zh').ok).toBe(false);
  });

  it('shows the words that turned a right figure round', () => {
    const r = checkFigures('至少500件', 'zh', 'at most 500 pcs', 'en');
    expect(r.missing.map((f) => f.display)).toEqual(['至少 500']);
    expect(r.unexpected.map((f) => f.display)).toEqual(['at most 500']);
    expect(r.pairs).toEqual([]);
    expect(checkFigures('含税', 'zh', 'tax excluded', 'en').missing.map((f) => f.display)).toEqual(['含税']);
  });

  it('reads 半 after a counted unit as half of that unit', () => {
    const keys = (s: string): string[] => extractFigures(s, 'zh').map((f) => f.key);
    expect(keys('一打半')).toEqual(['number:18']);
    expect(keys('两万半')).toEqual(['number:25000']);
    expect(keys('2万半')).toEqual(['number:25000']);
    expect(keys('共三箱半')).toEqual(['number:3.5']);
    expect(keys('两万半成品')).toEqual(['number:20000']);
    expect(keys('三件半袖')).toEqual(['number:3']);
    expect(keys('月结30')).toEqual(['measure:day:30']);
  });

  it('says which unit changed when the number did not', () => {
    const { missing, unexpected } = checkFigures('500双', 'zh', '500 pieces', 'en');
    expect([missing[0]?.display, unexpected[0]?.display]).toEqual(['500 pairs', '500 pcs']);
  });

  it('names the rate that changed', () => {
    const { missing, unexpected } = checkFigures('每天500件', 'zh', '500 pcs per month', 'en');
    expect([missing.map((f) => f.raw), unexpected.map((f) => f.raw)]).toEqual([['每天'], ['per month']]);
  });

  it('accepts any text against itself', () => {
    const pairs = [...ALSO_SAME, ...MESSAGES, ...CHANGED].flatMap(([zh, en]) => [[zh, 'zh'], [en, 'en']] as [string, Locale][]);
    for (const [text, locale] of [...EXTRACT, ...NOT_FIGURES, ...pairs]) {
      expect(checkFigures(text, locale, text, locale).ok).toBe(true);
    }
  });

  it('flags every single wrong digit in every correct translation', () => {
    const missed: string[] = [];
    let tried = 0;
    for (const [zh, en] of SAME) {
      const [a, b]: [Locale, Locale] = ASCII.test(zh) ? ['en', 'zh'] : ['zh', 'en'];
      for (const [source, from, target, to] of [[zh, a, en, b], [en, b, zh, a]] as [string, Locale, string, Locale][]) {
        for (const m of target.matchAll(/\d/g)) {
          const wrong = target.slice(0, m.index) + ((Number(m[0]) + 3) % 10) + target.slice(m.index + 1);
          tried++;
          if (checkFigures(source, from, wrong, to).ok) missed.push(`${source} -> ${wrong}`);
        }
      }
    }
    expect(missed).toEqual([]);
    expect(tried).toBeGreaterThan(400);
  });

  it('never loses a digit, and always indexes the original, on random input', () => {
    const bits =
      '1 2 5 12 30 100 2027 1,500 0.5 万 千 百 十 一 二 三 五 两 半 个 件 双 天 月 日 号 年 周 块 元 毛 分 折 成 % $ ¥ RMB USD cm x * / - ~ 到 to or and of the a k million hundred dozen half one two March May day g m L XL US EU # ISO AQL " ( ) , 。 : . + 多 几 第 每 per pm BP- T 比 码 尺 米 斤 克'.split(' ');
    let seed = 7;
    const random = (n: number): number => {
      seed = (seed * 48271) % 2147483647;
      return seed % n;
    };
    const bad: string[] = [];
    for (let k = 0; k < 10_000; k++) {
      let text = '';
      for (let n = random(6) + 2; n > 0; n--) text += (bits[random(bits.length)] ?? '') + (random(3) === 0 ? ' ' : '');
      const figures = scan(text, random(2) ? 'zh' : 'en').map((f) => f.figure);
      const digits = [...text.matchAll(/\d/g)].map((m) => m.index);
      if (figures.some((f) => f.raw !== text.slice(f.start, f.end) || f.raw === '' || /undefined|NaN/.test(f.key + f.display))) bad.push(text);
      if (digits.some((d) => !figures.some((f) => f.start <= d && d < f.end))) bad.push(text);
    }
    expect(bad).toEqual([]);
  });

  it('returns the pairs it matched', () => {
    const { pairs } = checkFigures('500个，35元', 'zh', '¥35, 500 pcs', 'en');
    expect(pairs.map((p) => [p.source.raw, p.target.raw])).toEqual([['500', '500'], ['35元', '¥35']]);
  });
});

describe('speed', () => {
  const chat = 'MOQ 1.5万件，单价35.5元，尺寸30x20x15cm，3月15日前交货，30-35天，定金30%。BP-2201 two hundred and fifty pcs at $3.50. ';
  const inputs: [string, string][] = [
    ['dense chat', chat],
    ['digits', '1'],
    ['digit groups', '1,234,'],
    ['ranges', '30-'],
    ['Chinese digits', '一'],
    ['Chinese units', '千万亿百'],
    ['Chinese mixed', '三千五1万'],
    ['dots', 'a.a1-'],
    ['spaces', '1 '],
    ['only spaces', ' '],
    ['number words', 'two hundred and '],
    ['quotes', '1"'],
    ['slashes', '1/2/'],
    ['letters', 'a'],
    ['email-like', 'a1.b2.'],
    ['x', '1x'],
    ['hyphens', 'B-'],
    ['hyphens before a digit', 'b-b-b-1-'],
    ['size codes', '1码'],
    ['labels', '黑5白6'],
    ['pairs', '5双 '],
    ['pieces', '5 pcs '],
    ['rates', '每天5件 '],
    ['spend thresholds', '满1减'],
    ['feet', "40' "],
  ];
  it.each(inputs)('stays fast on 5,000 characters of %s', (_name, seed) => {
    const text = seed.repeat(Math.ceil(5000 / seed.length)).slice(0, 5000);
    for (let n = 0; n < 5; n++) extractFigures(text, 'zh');
    const times: number[] = [];
    for (let n = 0; n < 5; n++) {
      const start = performance.now();
      extractFigures(text, n % 2 ? 'zh' : 'en');
      times.push(performance.now() - start);
    }
    expect(Math.min(...times)).toBeLessThan(20);
  });

  it.each([...inputs, ['pairs against pieces', '5双 ', '5 pcs ']] as [string, string, string?][])('compares 5,000 characters of %s quickly', (_name, a, b = a) => {
    const fill = (seed: string): string => seed.repeat(Math.ceil(5000 / seed.length)).slice(0, 5000);
    const [source, target] = [fill(a), fill(b)];
    let best = Infinity;
    for (let n = 0; n < 6; n++) {
      const start = performance.now();
      checkFigures(source, 'zh', target, 'en');
      best = Math.min(best, performance.now() - start);
    }
    expect(best).toBeLessThan(60);
  });
});

describe('spans of time without a number', () => {
  it.each([
    ['We need about 15,000 pieces over the year.', '一年需要约15,000个。'],
    ['About 200 a week, all year.', '每周约200个，全年如此。'],
    ['The factory is closed for the whole month.', '工厂停工一个月。'],
  ])('%s', (en, zh) => {
    expect(checkFigures(en, 'en', zh, 'zh')).toMatchObject({ ok: true });
    expect(checkFigures(zh, 'zh', en, 'en')).toMatchObject({ ok: true });
  });
  it('still catches a changed span', () => expect(checkFigures('一年需要15,000个', 'zh', '15,000 pieces over two years', 'en').ok).toBe(false));
});

it('does not mark the one in 上一家 or 下一步 as a quantity', () => {
  expect(extractFigures('上一家供应商的包用了2周就坏了，下一步怎么办？', 'zh').map((f) => f.raw)).toEqual(['2周']);
});

it('does not call a refusal and an offer swapped', () => {
  const zh = '2.80美元做不下来，12安的布料成本就占了一大半。如果吊牌由您那边提供，我们可以做到2.95美元，25天交货也能安排。';
  const en = "We can't get down to $2.80. The 12 oz fabric alone is more than half of the cost. If you supply the hangtags yourselves, we can do $2.95, and we can arrange delivery in 25 days.";
  expect(checkFigures(zh, 'zh', en, 'en')).toMatchObject({ ok: true });
  expect(checkFigures(en, 'en', zh, 'zh')).toMatchObject({ ok: true });
  expect(checkFigures('价格从2.95美元降到2.80美元', 'zh', 'The price went from $2.80 to $2.95', 'en').ok).toBe(false);
});

it.each([
  ['300件改成500件', 'change from 500 pcs to 300 pcs', false],
  ['300件改成500件', 'change from 300 pcs to 500 pcs', true],
  ['300件，请改成500件', 'Please change it from 500 pcs to 300 pcs', false],
  ['单价2.95美元，可以降到2.80美元', 'The unit price can come down from $2.80 to $2.95', false],
  ['单价2.95美元，可以降到2.80美元', 'The unit price is $2.95 and can come down to $2.80', true],
  ['降到2.80美元不行，我们可以做到2.95美元', "We can't come down to $2.80, but we can do $2.95", true],
])('keeps the direction of a change: %s / %s', (zh, en, ok) => {
  expect(checkFigures(zh, 'zh', en, 'en').ok).toBe(ok);
  expect(checkFigures(en, 'en', zh, 'zh').ok).toBe(ok);
});
