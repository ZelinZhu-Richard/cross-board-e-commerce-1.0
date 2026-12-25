/**
 * Sourcing and manufacturing glossary for bags, hats, shirts and shoes.
 *
 * Two uses: steer machine translation in the chat (match a message with `findGlossaryTerms`,
 * then give the model the matched pairs and notes) and explain a term to a user who does not know it.
 *
 * Rules for new terms:
 * - `en` and `zh` are what a buyer or factory would write in a message, ready to use as a translation.
 * - Matching ignores case, so do not add an English alias that is also an everyday word
 *   ("last", "upper", "balance", "handle", "reach"). Use the longer form ("shoe last").
 * - A surface form belongs to one term only. If it has a second meaning, say so in the note.
 * - Change GLOSSARY_VERSION on every content change, so cached translations can be invalidated.
 */
export const GLOSSARY_VERSION = '2026-12-25.1';

export interface GlossaryTerm {
  id: string;
  en: string;
  zh: string;
  enAliases?: string[];
  zhAliases?: string[];
  note_en: string;
  note_zh: string;
  domain:
    | 'trade'
    | 'logistics'
    | 'payment'
    | 'quality'
    | 'fabric'
    | 'bags'
    | 'hats'
    | 'shirts'
    | 'shoes'
    | 'decoration'
    | 'packaging';
}

const TRADE: GlossaryTerm[] = [
  {
    id: 'sampling', domain: 'trade', en: 'sample making', zh: '打样',
    enAliases: ['sampling', 'make a sample', 'make samples', 'sample development'], zhAliases: ['做样', '做样品', '开样'],
    note_en: 'The factory makes one or a few trial pieces for you to approve before the full order starts.',
    note_zh: '正式生产前，工厂先做一件或几件样品给客户确认。',
  },
  {
    id: 'sample', domain: 'trade', en: 'sample', zh: '样品', zhAliases: ['样板', '样衣', '样包', '样鞋'],
    note_en: 'A single piece used to check design, material and workmanship before you order in quantity.',
    note_zh: '批量下单前用来确认款式、材料和做工的单件产品。',
  },
  {
    id: 'pre-production-sample', domain: 'trade', en: 'pre-production sample', zh: '产前样',
    enAliases: ['PP sample', 'preproduction sample'], zhAliases: ['产前版', '产前板'],
    note_en: 'The last sample, made with the real bulk materials, that you approve before mass production begins.',
    note_zh: '用大货材料做的最后一个样品，客户确认后才开始批量生产。',
  },
  {
    id: 'bulk-production', domain: 'trade', en: 'bulk production', zh: '大货',
    enAliases: ['mass production', 'bulk order', 'bulk goods', 'bulk'], zhAliases: ['大货生产', '批量生产', '大批量生产'],
    note_en: 'The full production order, as opposed to samples; it does not mean goods that are large in size.',
    note_zh: '指样品确认后批量生产的正式订单货物，与样品相对，不是指体积大的货。',
  },
  {
    id: 'produce-goods', domain: 'trade', en: 'produce the order', zh: '做货',
    enAliases: ['produce the goods', 'make the goods'],
    note_en: 'Factory talk for producing the ordered goods, often used when discussing quality level or schedule.',
    note_zh: '工厂口语，指生产订单货物，常用于谈品质标准或生产安排。',
  },
  {
    id: 'pattern-making', domain: 'trade', en: 'pattern making', zh: '打版',
    enAliases: ['patternmaking', 'make the pattern'], zhAliases: ['打板', '制版'],
    note_en: 'Drafting the cutting pattern that sets the shape and size of a product; some factories also use the word for making the first sample.',
    note_zh: '制作决定产品形状和尺寸的裁剪纸样，有些工厂也用来指做第一个样品。',
  },
  {
    id: 'sample-fee', domain: 'trade', en: 'sample fee', zh: '版费',
    enAliases: ['sample charge', 'sample cost', 'sampling fee', 'pattern fee'], zhAliases: ['打样费', '样品费', '样板费', '板费', '打版费'],
    note_en: 'What the factory charges to make the pattern and sample; it is often refunded once the bulk order reaches an agreed quantity.',
    note_zh: '工厂制版和做样品收取的费用，大货达到约定数量后通常可以退还。',
  },
  {
    id: 'mold-fee', domain: 'trade', en: 'mold fee', zh: '开模费',
    enAliases: ['mold charge', 'mold cost', 'tooling fee', 'tooling cost', 'tooling charge'], zhAliases: ['模具费', '模费'],
    note_en: 'A one-time charge to make a custom mold, for example for a sole, buckle or rubber logo; agree in writing who owns the mold.',
    note_zh: '为鞋底、扣件、胶标等定制模具的一次性费用，建议书面约定模具归谁所有。',
  },
  {
    id: 'lead-time', domain: 'trade', en: 'lead time', zh: '交期',
    enAliases: ['delivery time', 'production time', 'turnaround time'], zhAliases: ['交货期', '货期', '交货时间', '生产周期'],
    note_en: 'How long the factory needs to finish the order, usually counted from deposit and sample approval and not including shipping.',
    note_zh: '工厂完成订单所需的时间，一般从收到定金并确认样品起算，不包括运输时间。',
  },
  {
    id: 'moq', domain: 'trade', en: 'MOQ', zh: '起订量',
    enAliases: ['minimum order quantity', 'minimum order', 'minimum quantity'], zhAliases: ['最小起订量', '最低起订量', '起订数量', '起批量'],
    note_en: 'The smallest quantity the factory accepts, often set per style and per color, not for the whole order.',
    note_zh: '工厂接单的最低数量，常按每款每色计算，而不是整张订单合计。',
  },
  {
    id: 'starting-price', domain: 'trade', en: 'starting price', zh: '起步价', enAliases: ['price starts from', 'prices start from'],
    note_en: 'The lowest price for a basic version or the largest quantity; your real price depends on material, logo and quantity.',
    note_zh: '基础款或最大数量对应的最低价格，实际价格要看材料、标志工艺和数量。',
  },
  {
    id: 'ready-stock', domain: 'trade', en: 'ready stock', zh: '现货',
    enAliases: ['in stock', 'stock goods', 'ready to ship'], zhAliases: ['库存现货', '有现货'],
    note_en: 'Finished goods already in the warehouse that can ship right away, usually without custom changes.',
    note_zh: '仓库里已经做好、可以马上发出的货，一般不能再改款。',
  },
  {
    id: 'made-to-order', domain: 'trade', en: 'made-to-order goods', zh: '期货',
    enAliases: ['made to order', 'produced to order'], zhAliases: ['订做', '定做'],
    note_en: 'Goods produced after you order and delivered on an agreed date, the opposite of ready stock; here it has nothing to do with financial futures.',
    note_zh: '下单后才生产、按约定日期交付的货，与现货相对，这里不是金融期货。',
  },
  {
    id: 'leftover-stock', domain: 'trade', en: 'leftover stock', zh: '尾货',
    enAliases: ['overstock', 'surplus stock', 'closeout stock', 'stock lot', 'overrun'], zhAliases: ['尾单', '库存尾货'],
    note_en: 'Goods left over from finished or cancelled orders, sold cheaply with limited sizes and colors and rarely repeatable.',
    note_zh: '订单完成或取消后剩下的货，价格低，但尺码颜色不全，一般无法补货。',
  },
  {
    id: 'clearance', domain: 'trade', en: 'clearance sale', zh: '甩货',
    enAliases: ['clearance stock', 'stock clearance'], zhAliases: ['清仓', '清货', '清仓甩货'],
    note_en: 'Selling stock off quickly at a low price; when a freight forwarder says 甩货, it means cargo was left off the ship instead.',
    note_zh: '低价快速处理库存；如果是货代说甩货，则指货物没装上船，等同于甩柜。',
  },
  {
    id: 'tax-included', domain: 'trade', en: 'tax included', zh: '含税',
    enAliases: ['including tax', 'tax inclusive', 'VAT included', 'including VAT'], zhAliases: ['含税价', '含票', '带票'],
    note_en: 'The quoted price already covers Chinese VAT (13% for most goods) and comes with a VAT invoice; it does not cover import tax in your country.',
    note_zh: '报价已包含国内增值税（多数货物为13%）并可开发票，不包括进口国的税费。',
  },
  {
    id: 'tax-excluded', domain: 'trade', en: 'tax excluded', zh: '不含税',
    enAliases: ['excluding tax', 'tax exclusive', 'VAT excluded', 'excluding VAT', 'without tax'], zhAliases: ['不含税价', '未税', '未税价', '不含票', '不带票'],
    note_en: 'The quoted price leaves out Chinese VAT, so the factory adds a percentage if you ask for a VAT invoice.',
    note_zh: '报价不包括国内增值税，如需开发票要另外加税点。',
  },
  {
    id: 'tax-points', domain: 'trade', en: 'invoice tax surcharge', zh: '税点',
    enAliases: ['tax surcharge'], zhAliases: ['开票税点', '加税点'],
    note_en: 'The extra percentage a factory adds to a tax-excluded price when it must issue a VAT invoice.',
    note_zh: '在不含税价基础上，开具发票时另外加收的百分比。',
  },
  {
    id: 'vat-invoice', domain: 'trade', en: 'VAT invoice', zh: '增值税发票',
    enAliases: ['fapiao', 'special VAT invoice'], zhAliases: ['增值税专用发票', '专票', '开票', '开发票'],
    note_en: 'The official Chinese tax invoice (fapiao), which an exporter needs in order to claim the export tax refund.',
    note_zh: '国内正式税务发票，出口企业办理退税时需要用到。',
  },
  {
    id: 'export-tax-refund', domain: 'trade', en: 'export tax refund', zh: '出口退税', enAliases: ['export tax rebate', 'export VAT refund'], zhAliases: ['退税'],
    note_en: 'VAT that the Chinese government pays back to the exporter after goods leave China, which can affect the price you are offered.',
    note_zh: '货物出口后国家退还给出口方的增值税，会影响对外报价。',
  },
  {
    id: 'tiered-pricing', domain: 'trade', en: 'tiered pricing', zh: '阶梯价',
    enAliases: ['tier pricing', 'volume pricing', 'price break', 'quantity discount'], zhAliases: ['梯度价', '阶梯报价'],
    note_en: 'The unit price drops as the order quantity passes set levels, for example 100, 500 and 1,000 pieces.',
    note_zh: '数量达到不同档位时单价递减，例如100件、500件、1000件各一个价。',
  },
  {
    id: 'repeat-order', domain: 'trade', en: 'repeat order', zh: '返单', enAliases: ['reorder', 're-order'], zhAliases: ['翻单'],
    note_en: 'Ordering the same product again; it is usually faster because the pattern and molds already exist.',
    note_zh: '同一款产品再次下单，纸样和模具已有，通常更快。',
  },
  {
    id: 'oem', domain: 'trade', en: 'OEM', zh: '代工', enAliases: ['contract manufacturing'], zhAliases: ['代加工', '来样加工', '来样定制', '来图定制'],
    note_en: 'The factory makes goods to your design and puts your brand on them.',
    note_zh: '工厂按客户的设计生产，并使用客户的品牌。',
  },
  {
    id: 'odm', domain: 'trade', en: 'ODM', zh: 'ODM', enAliases: ['original design manufacturing'],
    note_en: 'The factory provides its own design, which you can adjust and sell under your brand.',
    note_zh: '由工厂提供自己的设计，客户可以修改后用自己的品牌销售。',
  },
  {
    id: 'private-label', domain: 'trade', en: 'private label', zh: '贴牌', enAliases: ['white label'], zhAliases: ['贴牌生产', '换标'],
    note_en: 'An existing product is sold with your brand label, which needs less time and a lower quantity than a new design.',
    note_zh: '在现有产品上换成客户的品牌标，比开发新款更快、起订量更低。',
  },
  {
    id: 'stock-design', domain: 'trade', en: 'stock design', zh: '公版',
    enAliases: ['open design', 'existing mold', 'public mold'], zhAliases: ['公模', '公版款'],
    note_en: 'A generic pattern or mold that any customer may use, so there is no mold fee but others can sell the same shape.',
    note_zh: '任何客户都能用的通用版型或模具，不用付开模费，但别人也能卖同样的款。',
  },
  {
    id: 'private-mold', domain: 'trade', en: 'private mold', zh: '私模', enAliases: ['exclusive mold', 'custom mold'], zhAliases: ['私版'],
    note_en: 'A mold or design made for one customer that the factory should not offer to anyone else.',
    note_zh: '为某个客户单独开的模具或版型，工厂不应再给其他客户使用。',
  },
  {
    id: 'best-seller', domain: 'trade', en: 'best seller', zh: '爆款', enAliases: ['bestseller', 'hot seller', 'hot item'], zhAliases: ['热销款', '热卖款'],
    note_en: 'A style that is selling very fast right now; the word literally says "explosive style" but only means popular.',
    note_zh: '近期卖得特别好的款式，字面虽有“爆”字，只表示热销。',
  },
  {
    id: 'high-volume', domain: 'trade', en: 'high-volume sales', zh: '走量', zhAliases: ['跑量'],
    note_en: 'Selling large quantities at a small profit each; a factory may offer a better price for this kind of order.',
    note_zh: '靠大数量、低利润销售，工厂对这类订单可能给更低的价格。',
  },
  {
    id: 'dropshipping', domain: 'trade', en: 'dropshipping', zh: '一件代发', enAliases: ['drop shipping', 'drop ship', 'dropship'], zhAliases: ['代发'],
    note_en: 'The supplier ships single pieces straight to your customer, so you hold no stock.',
    note_zh: '供应商按单件直接发给你的顾客，你不需要囤货。',
  },
  {
    id: 'mixed-batch', domain: 'trade', en: 'mixed wholesale order', zh: '混批', enAliases: ['mix and match order', 'mixed order'], zhAliases: ['混款混色'],
    note_en: 'You can combine different styles, colors or sizes to reach the minimum order quantity.',
    note_zh: '可以把不同款式、颜色、尺码合在一起达到起批量。',
  },
  {
    id: 'merchandiser', domain: 'trade', en: 'order follow-up', zh: '跟单', enAliases: ['order merchandiser', 'merchandiser'], zhAliases: ['跟单员'],
    note_en: 'The person or job of tracking an order through materials, production, inspection and shipping.',
    note_zh: '从备料、生产、验货到出货全程跟进订单的工作或人员。',
  },
  {
    id: 'production-schedule', domain: 'trade', en: 'production schedule', zh: '排期', enAliases: ['production slot', 'production plan'], zhAliases: ['排单', '排产', '生产排期'],
    note_en: 'The place your order gets in the factory queue; a full schedule means a longer wait.',
    note_zh: '订单在工厂生产计划中的位置，排期满就要等更久。',
  },
  {
    id: 'rush-order', domain: 'trade', en: 'rush order', zh: '赶货', enAliases: ['urgent order', 'rush production'], zhAliases: ['加急', '急单', '加急单'],
    note_en: 'Producing faster than normal, which often costs more and raises the risk of quality problems.',
    note_zh: '比正常更快地赶制，通常要加钱，品质风险也更高。',
  },
  {
    id: 'subcontracting', domain: 'trade', en: 'subcontracting', zh: '外发', enAliases: ['subcontract', 'outsourced production'], zhAliases: ['外发加工'],
    note_en: 'The factory passes some or all of the work to another workshop; ask first, because it can change quality and compliance.',
    note_zh: '工厂把部分或全部工序交给其他厂做，应事先问清，因为会影响品质和合规。',
  },
  {
    id: 'tech-pack', domain: 'trade', en: 'tech pack', zh: '工艺单', enAliases: ['spec sheet', 'specification sheet', 'technical pack'], zhAliases: ['制单', '工艺文件'],
    note_en: 'The document with drawings, measurements, materials and logo positions that tells the factory exactly what to make.',
    note_zh: '写明图纸、尺寸、材料和标志位置的文件，工厂照此生产。',
  },
  {
    id: 'proforma-invoice', domain: 'trade', en: 'proforma invoice', zh: '形式发票', enAliases: ['pro forma invoice', 'PI'],
    note_en: 'A preliminary bill listing goods, price, terms and bank details that you check before paying the deposit.',
    note_zh: '列明货物、价格、条款和收款账户的预开单据，付定金前要核对。',
  },
];

const PAYMENT: GlossaryTerm[] = [
  {
    id: 'deposit', domain: 'payment', en: 'deposit', zh: '定金', enAliases: ['down payment'], zhAliases: ['大货定金'],
    note_en: 'Part payment (often 30%) that starts production; under Chinese law a buyer who breaks the contract can lose a 定金, and a seller who breaks it owes back double.',
    note_zh: '开始生产前先付的部分货款（常见为30%），按法律买方违约可能不退，卖方违约须双倍返还。',
  },
  {
    id: 'advance-payment', domain: 'payment', en: 'advance payment', zh: '订金', enAliases: ['prepayment'], zhAliases: ['预付款'],
    note_en: 'Money paid ahead that is normally treated as refundable; it sounds the same as 定金 in Chinese but does not carry the same legal penalty.',
    note_zh: '预先支付的款项，一般可以退还；与“定金”同音，但没有定金的法律罚则。',
  },
  {
    id: 'balance-payment', domain: 'payment', en: 'balance payment', zh: '尾款',
    enAliases: ['final payment', 'remaining balance', 'outstanding balance', 'balance due', 'pay the balance'], zhAliases: ['余款'],
    note_en: 'The rest of the money, often 70%, usually paid after inspection and before the goods ship.',
    note_zh: '扣除定金后剩下的货款（常见为70%），通常在验货后、发货前付清。',
  },
  {
    id: 'telegraphic-transfer', domain: 'payment', en: 'T/T', zh: '电汇', enAliases: ['telegraphic transfer', 'wire transfer', 'bank transfer', 'bank wire'], zhAliases: ['银行转账'],
    note_en: 'A bank-to-bank transfer; confirm the account name matches the company before you send money.',
    note_zh: '银行对银行的汇款，付款前应核对收款账户名称与公司名称一致。',
  },
  {
    id: 'letter-of-credit', domain: 'payment', en: 'letter of credit', zh: '信用证', enAliases: ['letters of credit', 'L/C', 'LC'],
    note_en: 'A bank promises to pay the supplier once the supplier hands over the exact shipping documents listed in it.',
    note_zh: '银行承诺在供应商提交符合要求的单据后付款。',
  },
  {
    id: 'credit-period', domain: 'payment', en: 'credit terms', zh: '账期', enAliases: ['credit period', 'net 30', 'net 60'], zhAliases: ['放账', '赊账'],
    note_en: 'The number of days after delivery that you may wait before paying; factories seldom give this to new customers.',
    note_zh: '收货后可以延后付款的天数，工厂一般不给新客户。',
  },
  {
    id: 'monthly-settlement', domain: 'payment', en: 'monthly settlement', zh: '月结', enAliases: ['monthly billing'],
    note_en: 'All orders in a month are paid together on an agreed date, usually for long-term customers only.',
    note_zh: '当月订单在约定日期统一结算，一般只给长期合作客户。',
  },
  {
    id: 'payment-slip', domain: 'payment', en: 'bank payment slip', zh: '水单', enAliases: ['remittance slip', 'payment slip', 'bank slip', 'proof of payment'], zhAliases: ['银行水单', '汇款底单', '付款凭证'],
    note_en: 'The bank receipt that proves you sent the money; it is not a water bill.',
    note_zh: '证明已经汇款的银行回单，与水费无关。',
  },
];

const LOGISTICS: GlossaryTerm[] = [
  {
    id: 'fob', domain: 'logistics', en: 'FOB', zh: 'FOB', enAliases: ['free on board'], zhAliases: ['离岸价', '船上交货'],
    note_en: 'The supplier pays to get the goods onto the ship at the named port; you pay sea freight, insurance and everything after.',
    note_zh: '供应商负责把货装上指定装运港的船，之后的海运费、保险等由买方承担。',
  },
  {
    id: 'exw', domain: 'logistics', en: 'EXW', zh: 'EXW', enAliases: ['ex works', 'ex-work'], zhAliases: ['工厂交货'],
    note_en: 'The price covers the goods at the factory door only; you arrange pickup, export clearance and all shipping.',
    note_zh: '价格只含工厂门口交货，提货、出口报关和全部运输由买方负责。',
  },
  {
    id: 'cif', domain: 'logistics', en: 'CIF', zh: 'CIF', enAliases: ['cost insurance and freight'], zhAliases: ['到岸价'],
    note_en: 'The supplier pays freight and insurance to your port, but you carry the risk once goods are on the ship, and you pay import costs.',
    note_zh: '供应商付到目的港的运费和保险，但货装船后风险归买方，进口费用也由买方承担。',
  },
  {
    id: 'dap', domain: 'logistics', en: 'DAP', zh: 'DAP', enAliases: ['delivered at place'], zhAliases: ['目的地交货'],
    note_en: 'The supplier delivers to your address, but you handle import clearance and pay duty and tax.',
    note_zh: '供应商送货到指定地点，进口清关和关税由买方负责。',
  },
  {
    id: 'ddp', domain: 'logistics', en: 'DDP', zh: 'DDP', enAliases: ['delivered duty paid'], zhAliases: ['完税后交货'],
    note_en: 'The supplier delivers to your address with import duty and tax already paid, so the price is the full landed cost.',
    note_zh: '供应商送货到指定地点，并承担进口清关、关税和税费。',
  },
  {
    id: 'double-clearance', domain: 'logistics', en: 'door-to-door with duties included', zh: '双清包税', enAliases: ['door to door duty paid', 'duties included'], zhAliases: ['双清', '包税'],
    note_en: 'A forwarder service covering export clearance, import clearance and duty; ask who the importer of record is and get proof of the duty paid.',
    note_zh: '货代包办出口报关、进口清关和关税的服务，应问清进口商是谁并索取完税凭证。',
  },
  {
    id: 'ship-by-container', domain: 'logistics', en: 'ship by container', zh: '走柜', enAliases: ['container shipping', 'container shipment'], zhAliases: ['走整柜'],
    note_en: 'Sending the goods by sea container instead of courier or air; the phrase does not mean a walking cabinet.',
    note_zh: '用集装箱走海运出货，区别于快递或空运。',
  },
  {
    id: 'lcl', domain: 'logistics', en: 'LCL', zh: '拼柜', enAliases: ['less than container load', 'shared container', 'consolidated container'], zhAliases: ['拼箱', '散货拼柜'],
    note_en: 'Your goods share a container with other shippers and you pay for the space you use, which suits small orders.',
    note_zh: '与其他货主共用一个集装箱，按所占体积付费，适合小批量。',
  },
  {
    id: 'fcl', domain: 'logistics', en: 'FCL', zh: '整柜', enAliases: ['full container load', 'full container'], zhAliases: ['整箱运输'],
    note_en: 'You book a whole container for your goods only, which is cheaper per unit when you can fill most of it.',
    note_zh: '一个集装箱只装你的货，装得较满时单件运费更低。',
  },
  {
    id: 'twenty-foot-container', domain: 'logistics', en: '20ft container', zh: '小柜', enAliases: ['20 foot container', '20GP'], zhAliases: ['20尺柜', '20尺小柜'],
    note_en: 'A 20-foot container, which holds roughly 25 to 28 cubic meters in practice.',
    note_zh: '20英尺集装箱，实际约可装25至28立方米。',
  },
  {
    id: 'forty-foot-high-cube', domain: 'logistics', en: '40ft high cube container', zh: '高柜', enAliases: ['40HQ', '40HC', 'high cube', '40 foot high cube container'], zhAliases: ['40尺高柜'],
    note_en: 'A 40-foot container that is extra tall and holds roughly 65 to 68 cubic meters in practice.',
    note_zh: '40英尺加高集装箱，实际约可装65至68立方米。',
  },
  {
    id: 'rolled-cargo', domain: 'logistics', en: 'rolled cargo', zh: '甩柜', enAliases: ['rolled container', 'rolled shipment', 'container was rolled'], zhAliases: ['被甩柜'],
    note_en: 'The shipping line left your container off the planned ship, often because it was overbooked, so it goes on a later one.',
    note_zh: '船公司因爆舱等原因没把货柜装上原定船只，只能改下一班船。',
  },
  {
    id: 'ship-out', domain: 'logistics', en: 'ship out the goods', zh: '出货', enAliases: ['ship the goods', 'dispatch the goods'], zhAliases: ['走货', '发货'],
    note_en: 'The goods leave the factory or warehouse; this is the departure date, not the arrival date.',
    note_zh: '货物离开工厂或仓库，指发出时间，不是到货时间。',
  },
  {
    id: 'freight-forwarder', domain: 'logistics', en: 'freight forwarder', zh: '货代', enAliases: ['forwarder', 'shipping agent'], zhAliases: ['货运代理'],
    note_en: 'A company that books shipping space and handles transport and customs paperwork for you.',
    note_zh: '代为订舱、安排运输和办理报关文件的公司。',
  },
  {
    id: 'export-declaration', domain: 'logistics', en: 'export declaration', zh: '报关', enAliases: ['export customs declaration', 'customs declaration'], zhAliases: ['出口报关'],
    note_en: 'Filing the goods with customs, most often on the export side in China.',
    note_zh: '向海关申报货物，多指在中国的出口申报。',
  },
  {
    id: 'customs-clearance', domain: 'logistics', en: 'customs clearance', zh: '清关', enAliases: ['import clearance', 'clear customs'], zhAliases: ['进口清关'],
    note_en: 'Getting goods released by customs in the destination country after documents, duty and tax are settled.',
    note_zh: '在目的国提交文件、缴清税费后由海关放行货物。',
  },
  {
    id: 'import-duty', domain: 'logistics', en: 'import duty', zh: '关税', enAliases: ['customs duty', 'import tariff', 'tariff'], zhAliases: ['进口关税', '进口税'],
    note_en: 'Tax charged by the destination country, based on product type, origin and declared value.',
    note_zh: '进口国按产品类别、原产地和申报价值征收的税。',
  },
  {
    id: 'hs-code', domain: 'logistics', en: 'HS code', zh: '海关编码', enAliases: ['tariff code', 'HTS code'], zhAliases: ['HS编码', '商品编码'],
    note_en: 'The product number customs uses to set duty; material matters, so a cotton bag and a leather bag have different codes.',
    note_zh: '海关用来确定税率的商品编号，材质不同编码也不同，例如棉布包和皮包。',
  },
  {
    id: 'certificate-of-origin', domain: 'logistics', en: 'certificate of origin', zh: '原产地证', enAliases: ['certificates of origin'], zhAliases: ['产地证', '原产地证书'],
    note_en: 'A document that proves where goods were made, which customs may need and which can lower duty under trade agreements.',
    note_zh: '证明货物生产地的文件，清关时可能需要，有贸易协定时还可减免关税。',
  },
  {
    id: 'bill-of-lading', domain: 'logistics', en: 'bill of lading', zh: '提单', enAliases: ['bills of lading', 'B/L'], zhAliases: ['海运提单'],
    note_en: 'The sea shipping document that serves as receipt and, in its original form, is needed to collect the goods.',
    note_zh: '海运货物的收据和提货凭证，正本提单用于提货。',
  },
  {
    id: 'telex-release', domain: 'logistics', en: 'telex release', zh: '电放', zhAliases: ['电放提单'],
    note_en: 'The carrier releases goods at the destination without a paper bill of lading, usually after the supplier has been fully paid.',
    note_zh: '不凭正本提单，由船公司通知目的港放货，通常在供应商收齐货款后办理。',
  },
  {
    id: 'cbm', domain: 'logistics', en: 'CBM', zh: '立方米', enAliases: ['cubic meter'], zhAliases: ['立方数', '方数'],
    note_en: 'Cubic meters, the volume measure used to price shared-container sea freight.',
    note_zh: '货物体积单位，拼柜海运按立方米计费。',
  },
  {
    id: 'volumetric-weight', domain: 'logistics', en: 'volumetric weight', zh: '体积重', enAliases: ['dimensional weight', 'DIM weight', 'volume weight'], zhAliases: ['材积重', '体积重量'],
    note_en: 'A weight worked out from carton size; air and courier companies charge it when it is higher than the real weight.',
    note_zh: '按箱子尺寸折算的重量，大于实际重量时空运和快递按它收费。',
  },
  {
    id: 'bulky-cargo', domain: 'logistics', en: 'light bulky cargo', zh: '泡货', enAliases: ['bulky goods', 'bulky cargo'], zhAliases: ['抛货'],
    note_en: 'Goods that take much space but weigh little, such as hats and stuffed bags, so freight is charged by volume.',
    note_zh: '体积大、重量轻的货物，如帽子和填充好的包，运费按体积计算。',
  },
  {
    id: 'cut-off', domain: 'logistics', en: 'customs cut-off', zh: '截关', enAliases: ['cut-off date', 'cutoff date', 'closing date for customs'], zhAliases: ['截关日', '截关时间'],
    note_en: 'The last time to finish export customs release for a given ship; missing it means waiting for the next sailing.',
    note_zh: '某班船办完出口报关放行的最后时间，错过只能等下一班。',
  },
  {
    id: 'freight-collect', domain: 'logistics', en: 'freight collect', zh: '到付', enAliases: ['shipping paid by receiver'], zhAliases: ['运费到付'],
    note_en: 'The receiver pays the shipping cost, which is common when a factory sends samples.',
    note_zh: '运费由收件人支付，工厂寄样时很常见。',
  },
];

const QUALITY: GlossaryTerm[] = [
  {
    id: 'inspection', domain: 'quality', en: 'goods inspection', zh: '验货',
    enAliases: ['quality inspection', 'pre-shipment inspection', 'final inspection', 'inspect the goods'], zhAliases: ['出货前检验', '尾期验货', '终检'],
    note_en: 'Checking finished goods against the order before shipping, ideally before you pay the balance.',
    note_zh: '发货前按订单要求检查成品，最好在付尾款之前完成。',
  },
  {
    id: 'aql', domain: 'quality', en: 'AQL', zh: 'AQL', enAliases: ['acceptance quality limit', 'acceptable quality level'], zhAliases: ['接收质量限', '合格质量水平'],
    note_en: 'A sampling standard that sets how many defects are allowed in a checked batch; 2.5 for major and 4.0 for minor defects is common.',
    note_zh: '抽样检验标准，规定抽检中允许的缺陷数量，常见为主要缺陷2.5、次要缺陷4.0。',
  },
  {
    id: 'sealed-sample', domain: 'quality', en: 'sealed sample', zh: '封样', enAliases: ['golden sample', 'approved sample', 'counter sample'], zhAliases: ['封样品', '确认样', '签样'],
    note_en: 'The approved sample that both sides sign and keep, used to judge whether the bulk goods are right.',
    note_zh: '双方签字留存的确认样品，作为判断大货是否合格的依据。',
  },
  {
    id: 'color-difference', domain: 'quality', en: 'color difference', zh: '色差', enAliases: ['color variation', 'color deviation', 'shade variation', 'off color'],
    note_en: 'The color does not exactly match the approved sample, or varies between pieces or batches; agree on an acceptable range.',
    note_zh: '颜色与确认样或各批次之间不一致，应事先约定可接受范围。',
  },
  {
    id: 'dye-lot-variation', domain: 'quality', en: 'dye lot variation', zh: '缸差', enAliases: ['dye lot difference', 'dye lot'], zhAliases: ['批次色差'],
    note_en: 'Small color changes between batches of fabric dyed at different times, so order all fabric for one style together.',
    note_zh: '不同染缸或批次染出的面料之间的轻微色差，同一款面料最好一次染够。',
  },
  {
    id: 'shrinkage', domain: 'quality', en: 'shrinkage', zh: '缩水', enAliases: ['shrink', 'shrinkage rate'], zhAliases: ['缩水率'],
    note_en: 'How much fabric gets smaller after washing, given as a percentage; it is about size, not about cutting quantity.',
    note_zh: '面料洗后尺寸变小的程度，用百分比表示，不是指数量或品质打折扣。',
  },
  {
    id: 'color-fastness', domain: 'quality', en: 'color fastness', zh: '色牢度', enAliases: ['colorfastness'], zhAliases: ['染色牢度'],
    note_en: 'How well color resists washing, rubbing and light, graded from 1 (poor) to 5 (best), or up to 8 for light.',
    note_zh: '颜色耐洗、耐摩擦、耐光的程度，一般1级最差5级最好，耐光最高8级。',
  },
  {
    id: 'pilling', domain: 'quality', en: 'pilling', zh: '起球', zhAliases: ['起毛球'],
    note_en: 'Small balls of fiber that form on fabric when it rubs.',
    note_zh: '面料摩擦后表面形成的小毛球。',
  },
  {
    id: 'tolerance', domain: 'quality', en: 'size tolerance', zh: '公差', enAliases: ['tolerance', 'measurement tolerance'], zhAliases: ['尺寸公差', '误差范围'],
    note_en: 'The allowed difference from the stated measurement, for example plus or minus 1 cm.',
    note_zh: '实际尺寸与标准尺寸之间允许的差值，例如正负1厘米。',
  },
  {
    id: 'defective-goods', domain: 'quality', en: 'defective goods', zh: '次品', enAliases: ['defective item', 'defective product', 'factory seconds', 'B-grade goods'], zhAliases: ['不良品', '残次品'],
    note_en: 'Pieces that fail the quality standard; agree up front whether they are replaced, repaired or refunded.',
    note_zh: '不符合品质标准的产品，应事先约定换货、返修还是退款。',
  },
  {
    id: 'loose-threads', domain: 'quality', en: 'loose threads', zh: '线头', enAliases: ['loose thread', 'untrimmed thread', 'thread ends'],
    note_en: 'Thread ends left untrimmed after sewing, normally counted as a minor defect.',
    note_zh: '车缝后没剪干净的线尾，一般算轻微缺陷。',
  },
  {
    id: 'skipped-stitch', domain: 'quality', en: 'skipped stitch', zh: '跳针', enAliases: ['skip stitch'], zhAliases: ['跳线'],
    note_en: 'A gap where the sewing machine missed a stitch, which can make the seam open.',
    note_zh: '缝纫时漏掉针迹，可能导致缝口裂开。',
  },
  {
    id: 'needle-detection', domain: 'quality', en: 'needle detection', zh: '验针', enAliases: ['needle detector', 'metal detection'], zhAliases: ['过验针机', '检针'],
    note_en: 'Goods pass through a metal detector to make sure no broken needle is left inside, which matters most for children\'s items.',
    note_zh: '产品通过检测机，确保没有断针残留，童装童鞋尤其重要。',
  },
  {
    id: 'factory-audit', domain: 'quality', en: 'factory audit', zh: '验厂', enAliases: ['social audit', 'BSCI audit'], zhAliases: ['工厂审核'],
    note_en: 'A check of the factory itself, such as working conditions, safety and quality systems, not of the goods.',
    note_zh: '检查工厂本身的用工、安全和品质体系，不是检查货物。',
  },
  {
    id: 'hand-feel', domain: 'quality', en: 'hand feel', zh: '手感', enAliases: ['handfeel', 'feel of the fabric'],
    note_en: 'How a material feels when touched, such as soft, crisp or thick; judge it from a real swatch, not a photo.',
    note_zh: '材料摸起来的感觉，如柔软、挺括、厚实，应以实物布样为准。',
  },
];

const FABRIC: GlossaryTerm[] = [
  {
    id: 'color-card', domain: 'fabric', en: 'color card', zh: '色卡', enAliases: ['color chart', 'color swatch', 'swatch card'], zhAliases: ['色样', '布卡'],
    note_en: 'A card with real pieces of material in every available color; choose from it because screen colors are not accurate.',
    note_zh: '贴有各颜色实物材料的卡片，屏幕颜色不准，应以色卡选色。',
  },
  {
    id: 'pantone', domain: 'fabric', en: 'Pantone color', zh: '潘通色号', enAliases: ['Pantone', 'Pantone code', 'Pantone number'], zhAliases: ['潘通', '潘通色'],
    note_en: 'A worldwide color numbering system; codes ending in TCX are for textiles and those ending in C are for coated paper.',
    note_zh: '国际通用的颜色编号，TCX结尾用于纺织品，C结尾用于铜版纸印刷。',
  },
  {
    id: 'fabric-weight', domain: 'fabric', en: 'fabric weight', zh: '克重', enAliases: ['GSM', 'grams per square meter', 'grammage'], zhAliases: ['面料克重', '平方克重'],
    note_en: 'Weight of the fabric in grams per square meter (gsm); a higher number usually means thicker cloth, and T-shirts are often 160 to 220.',
    note_zh: '每平方米面料的克数，数字越大通常越厚，T恤常见160至220克。',
  },
  {
    id: 'canvas', domain: 'fabric', en: 'canvas', zh: '帆布', enAliases: ['canvas fabric', 'cotton canvas'], zhAliases: ['棉帆布', '全棉帆布'],
    note_en: 'Strong plain-woven cloth sold by ounces per square yard (安 in Chinese), where 1 oz is about 34 gsm: 8 oz is about 270, 12 oz about 407 and 16 oz about 543 gsm.',
    note_zh: '结实的平纹厚布，常按“安”（每平方码盎司数）报厚度，1安约34克/平方米：8安约270克，12安约407克，16安约543克。',
  },
  {
    id: 'yarn-count', domain: 'fabric', en: 'yarn count', zh: '支数', enAliases: ['thread count of yarn', 'cotton count'], zhAliases: ['纱支'],
    note_en: 'How fine the yarn is, such as 21s, 32s or 40s; for cotton a higher number means finer yarn and usually thinner, smoother cloth.',
    note_zh: '纱线的粗细，如21支、32支、40支，棉纱支数越高越细，布面通常更薄更滑。',
  },
  {
    id: 'combed-cotton', domain: 'fabric', en: 'combed cotton', zh: '精梳棉', zhAliases: ['精棉'],
    note_en: 'Cotton with the short fibers combed out, so it is smoother, stronger and pills less than ordinary carded cotton.',
    note_zh: '去除短纤维后的棉，比普通普梳棉更光滑结实、不易起球。',
  },
  {
    id: 'polyester', domain: 'fabric', en: 'polyester', zh: '涤纶', zhAliases: ['聚酯纤维'],
    note_en: 'A strong, quick-drying synthetic fiber that keeps its shape and is needed for sublimation printing.',
    note_zh: '结实、快干、不易变形的合成纤维，热升华印花需要用它。',
  },
  {
    id: 'poly-cotton', domain: 'fabric', en: 'poly-cotton blend', zh: '涤棉', enAliases: ['polycotton', 'poly cotton', 'cotton polyester blend', 'TC fabric'], zhAliases: ['TC布', '棉涤', 'CVC面料'],
    note_en: 'A mix of polyester and cotton; TC has more polyester and CVC has more cotton, so ask for the exact percentage.',
    note_zh: '涤纶与棉混纺，TC涤多、CVC棉多，应问清具体比例。',
  },
  {
    id: 'recycled-polyester', domain: 'fabric', en: 'recycled polyester', zh: '再生涤纶', enAliases: ['RPET', 'recycled PET'], zhAliases: ['再生聚酯', 'RPET面料'],
    note_en: 'Polyester made from used plastic such as bottles; ask for a GRS certificate to support the claim.',
    note_zh: '用回收塑料瓶等制成的涤纶，应索取GRS证书作为依据。',
  },
  {
    id: 'oxford-fabric', domain: 'fabric', en: 'Oxford fabric', zh: '牛津布', enAliases: ['Oxford cloth', 'Oxford polyester'],
    note_en: 'For bags this is coated polyester or nylon rated in denier, such as 210D or 600D; for shirts, oxford is a cotton weave called 牛津纺.',
    note_zh: '箱包用的涂层涤纶或尼龙布，按210D、600D等区分；衬衫用的棉质叫牛津纺，两者不同。',
  },
  {
    id: 'non-woven', domain: 'fabric', en: 'non-woven fabric', zh: '无纺布', enAliases: ['nonwoven', 'nonwoven fabric', 'non-woven'], zhAliases: ['不织布'],
    note_en: 'A low-cost sheet of bonded fibers, used for giveaway shopping bags and dust bags.',
    note_zh: '纤维粘合而成的低成本材料，常用于广告购物袋和防尘袋。',
  },
  {
    id: 'knitted-fabric', domain: 'fabric', en: 'knitted fabric', zh: '针织', enAliases: ['knit fabric'], zhAliases: ['针织布', '针织面料'],
    note_en: 'Fabric made of loops, so it stretches; T-shirts and polo shirts use it.',
    note_zh: '由线圈编织而成，有弹性，T恤和Polo衫多用。',
  },
  {
    id: 'woven-fabric', domain: 'fabric', en: 'woven fabric', zh: '梭织', zhAliases: ['梭织布', '机织布', '梭织面料'],
    note_en: 'Fabric made of crossed yarns with little stretch, used for dress shirts, canvas bags and many caps.',
    note_zh: '经纬纱交织而成，弹性小，衬衫、帆布包和许多帽子都用它。',
  },
  {
    id: 'single-jersey', domain: 'fabric', en: 'single jersey', zh: '汗布', enAliases: ['jersey fabric', 'cotton jersey'], zhAliases: ['单面布', '平纹针织布'],
    note_en: 'The light, smooth knit used for most T-shirts; the Chinese name says "sweat cloth" but it is ordinary T-shirt fabric.',
    note_zh: '多数T恤使用的轻薄单面针织布。',
  },
  {
    id: 'pique', domain: 'fabric', en: 'piqué', zh: '珠地布', enAliases: ['pique fabric', 'pique cotton'], zhAliases: ['珠地', '珠地棉'],
    note_en: 'A knit with small raised dots or holes, the classic polo shirt fabric.',
    note_zh: '表面有小凸点或网眼的针织布，是Polo衫的经典面料。',
  },
  {
    id: 'twill', domain: 'fabric', en: 'twill', zh: '斜纹布', enAliases: ['cotton twill', 'twill fabric'], zhAliases: ['斜纹', '全棉斜纹'],
    note_en: 'A weave with diagonal lines, durable and common for baseball caps.',
    note_zh: '布面有斜向纹路，耐用，常用于棒球帽。',
  },
  {
    id: 'top-grain-leather', domain: 'fabric', en: 'top-layer cowhide', zh: '头层牛皮', enAliases: ['top grain leather', 'full grain leather', 'top layer leather'], zhAliases: ['头层皮'],
    note_en: 'Leather from the outer layer of the hide, stronger and more costly than split leather.',
    note_zh: '牛皮最外面的一层，比二层皮更结实也更贵。',
  },
  {
    id: 'split-leather', domain: 'fabric', en: 'split leather', zh: '二层牛皮', enAliases: ['split cowhide'], zhAliases: ['二层皮'],
    note_en: 'Leather from the lower layer of the hide, often coated; it is real leather but cheaper and less durable than the top layer.',
    note_zh: '牛皮剖下的下层，表面多有涂层，也是真皮，但更便宜、耐用性较差。',
  },
  {
    id: 'genuine-leather', domain: 'fabric', en: 'genuine leather', zh: '真皮', enAliases: ['real leather'],
    note_en: 'Any real animal leather; the word says nothing about grade, so ask whether it is top layer or split.',
    note_zh: '泛指天然动物皮革，不代表等级，应问清是头层还是二层。',
  },
  {
    id: 'pu-leather', domain: 'fabric', en: 'PU leather', zh: 'PU皮', enAliases: ['faux leather', 'vegan leather', 'synthetic leather', 'artificial leather', 'PU'], zhAliases: ['人造革', '仿皮', '人造皮', 'PU革'],
    note_en: 'Man-made leather with a polyurethane surface; cheap versions can peel after a few years.',
    note_zh: '表面为聚氨酯涂层的人造皮革，低档的用几年可能会起皮。',
  },
  {
    id: 'suede', domain: 'fabric', en: 'suede', zh: '反绒皮', enAliases: ['suede leather'], zhAliases: ['翻毛皮', '麂皮', '反毛皮'],
    note_en: 'Leather with a soft, fuzzy surface; 麂皮绒 usually means a synthetic look-alike, so confirm which one is quoted.',
    note_zh: '表面起绒的皮革；“麂皮绒”多为仿制面料，报价时应确认是哪一种。',
  },
];

const BAGS: GlossaryTerm[] = [
  {
    id: 'tote-bag', domain: 'bags', en: 'tote bag', zh: '托特包', enAliases: ['tote'], zhAliases: ['帆布袋'],
    note_en: 'An open bag with two handles; cotton canvas ones are often called 帆布袋.',
    note_zh: '双提手的敞口大包，棉帆布的常叫帆布袋。',
  },
  {
    id: 'zipper', domain: 'bags', en: 'zipper', zh: '拉链', enAliases: ['zip'],
    note_en: 'Zippers are sized by number, such as 3, 5 or 8, where a bigger number means wider and stronger teeth.',
    note_zh: '拉链按号数区分，如3号、5号、8号，号数越大链牙越宽越结实。',
  },
  {
    id: 'ykk-zipper', domain: 'bags', en: 'YKK zipper', zh: 'YKK拉链', enAliases: ['YKK', 'YKK zip'],
    note_en: 'Zippers from the Japanese brand YKK, which cost more than local ones; ask for purchase proof because copies exist.',
    note_zh: '日本YKK品牌拉链，比普通国产拉链贵，市面有仿品，应要求提供采购凭证。',
  },
  {
    id: 'zipper-slider', domain: 'bags', en: 'zipper slider', zh: '拉头', enAliases: ['zipper head'], zhAliases: ['拉链头'],
    note_en: 'The part that moves along the zipper to open and close it.',
    note_zh: '在链牙上滑动、开合拉链的部件。',
  },
  {
    id: 'zipper-puller', domain: 'bags', en: 'zipper pull', zh: '拉片', enAliases: ['zipper puller', 'puller', 'zip pull'], zhAliases: ['拉牌'],
    note_en: 'The tab you hold to move the zipper, a popular place for a custom logo.',
    note_zh: '拉动拉链时手捏的小片，常用来做定制标志。',
  },
  {
    id: 'hardware', domain: 'bags', en: 'metal hardware', zh: '五金', enAliases: ['hardware', 'metal fittings'], zhAliases: ['五金件', '五金配件'],
    note_en: 'All metal parts on a bag, such as buckles, rings, snaps and rivets.',
    note_zh: '包上的所有金属配件，如扣、环、磁扣和铆钉。',
  },
  {
    id: 'plating', domain: 'bags', en: 'electroplating', zh: '电镀', enAliases: ['plating', 'plated finish'], zhAliases: ['镀层', '挂镀'],
    note_en: 'A thin metal coating that gives hardware its color, such as light gold or gunmetal; poor plating fades or rusts.',
    note_zh: '给五金上色的金属镀层，如浅金、枪色，质量差会褪色或生锈。',
  },
  {
    id: 'tri-glide', domain: 'bags', en: 'strap adjuster', zh: '日字扣', enAliases: ['tri-glide', 'tri glide buckle', 'strap slider'], zhAliases: ['日字环', '调节扣'],
    note_en: 'The buckle that changes strap length, named in Chinese for its shape like the character 日.',
    note_zh: '用来调节肩带长短的扣，因形状像“日”字而得名。',
  },
  {
    id: 'snap-hook', domain: 'bags', en: 'swivel snap hook', zh: '狗扣', enAliases: ['snap hook', 'swivel hook', 'lobster clasp', 'dog clip'], zhAliases: ['钩扣', '龙虾扣'],
    note_en: 'A spring clip for detachable straps; the Chinese name says "dog buckle" but it is a normal bag part.',
    note_zh: '用于可拆肩带的弹簧钩扣，是箱包常用五金。',
  },
  {
    id: 'magnetic-snap', domain: 'bags', en: 'magnetic snap', zh: '磁扣', enAliases: ['magnetic closure', 'magnetic button'], zhAliases: ['磁吸扣', '吸铁扣', '磁铁扣'],
    note_en: 'A two-part magnet closure for a bag opening or flap.',
    note_zh: '用于袋口或翻盖的磁铁扣合件。',
  },
  {
    id: 'side-release-buckle', domain: 'bags', en: 'side-release buckle', zh: '插扣', enAliases: ['quick release buckle', 'plastic buckle'],
    note_en: 'The plastic clip that opens when you squeeze both sides, common on backpacks and waist bags.',
    note_zh: '捏住两侧即可打开的塑料扣，常见于背包和腰包。',
  },
  {
    id: 'natural-canvas', domain: 'bags', en: 'natural canvas', zh: '本白帆布', enAliases: ['undyed canvas', 'unbleached canvas'], zhAliases: ['原色帆布', '本色帆布'],
    note_en: 'Cotton canvas in its own off-white color, neither bleached nor dyed.',
    note_zh: '未漂白、未染色的棉帆布，呈米白色。',
  },
  {
    id: 'bag-handle', domain: 'bags', en: 'bag handle', zh: '手挽', enAliases: ['carry handle', 'top handle'], zhAliases: ['提手', '手提带'],
    note_en: 'The part you hold in your hand; 手挽 is the usual word in Guangdong bag factories.',
    note_zh: '手提包时握住的部分，广东箱包厂习惯叫手挽。',
  },
  {
    id: 'lining', domain: 'bags', en: 'lining', zh: '里布', enAliases: ['lining fabric', 'inner lining'], zhAliases: ['内衬', '内里', '里料'],
    note_en: 'The fabric on the inside of a bag, hat or shoe.',
    note_zh: '包、帽或鞋内侧使用的面料。',
  },
  {
    id: 'edge-paint', domain: 'bags', en: 'edge paint', zh: '油边', enAliases: ['edge painting', 'painted edge', 'edge coating'], zhAliases: ['边油'],
    note_en: 'Colored coating brushed on cut leather edges to seal them; good work needs several coats and does not crack.',
    note_zh: '涂在皮料裁边上封边的有色涂料，好的做工要涂多遍且不开裂。',
  },
  {
    id: 'edge-binding', domain: 'bags', en: 'edge binding', zh: '包边', enAliases: ['bound seam', 'bias binding', 'binding tape'], zhAliases: ['滚边'],
    note_en: 'A strip of fabric sewn over raw edges so they look clean and do not fray.',
    note_zh: '用布条包住毛边车缝，使边缘整齐、不散边。',
  },
  {
    id: 'seam-sealing', domain: 'bags', en: 'seam taping', zh: '压胶', enAliases: ['seam sealing', 'seam sealed', 'taped seam', 'heat-sealed seam'], zhAliases: ['压胶条', '热压胶条'],
    note_en: 'Heat-pressing waterproof tape over the stitching so water cannot enter; for logos it can mean a bonded rubber or film piece, so confirm.',
    note_zh: '在车缝处热压防水胶条以防渗水；谈标志工艺时也可能指热压胶片，应确认。',
  },
  {
    id: 'paper-pattern', domain: 'bags', en: 'paper pattern', zh: '纸格', enAliases: ['cutting pattern'], zhAliases: ['纸样'],
    note_en: 'The set of templates used to cut each part; bag factories say 纸格 and clothing factories say 纸样.',
    note_zh: '裁剪各部件用的样板，箱包厂叫纸格，服装厂叫纸样。',
  },
  {
    id: 'grommet', domain: 'bags', en: 'grommet', zh: '鸡眼', enAliases: ['eyelet', 'metal eyelet'], zhAliases: ['鸡眼扣', '金属扣眼'],
    note_en: 'A metal ring that reinforces a hole for a cord or lace; the Chinese word literally says "chicken eye".',
    note_zh: '加固穿绳孔的金属圈。',
  },
  {
    id: 'gusset', domain: 'bags', en: 'gusset', zh: '侧围', enAliases: ['side gusset', 'gusset panel'], zhAliases: ['包侧围', '底围'],
    note_en: 'The strip between front and back that gives a bag its depth; it is not a metal bracket.',
    note_zh: '前后片之间、决定包身厚度的围片，不是机械里的角撑板。',
  },
  {
    id: 'piping', domain: 'bags', en: 'piping', zh: '嵌线', enAliases: ['piped edge', 'piping cord'], zhAliases: ['嵌条', '包骨'],
    note_en: 'A thin covered cord sewn into a seam to keep the edge in shape; it has nothing to do with pipes.',
    note_zh: '夹在车缝里的细包芯条，使边缘挺括，与管道无关。',
  },
  {
    id: 'crossbody-bag', domain: 'bags', en: 'crossbody bag', zh: '斜挎包', enAliases: ['crossbody', 'cross body bag'], zhAliases: ['斜背包'],
    note_en: 'A bag with a long strap worn across the chest.',
    note_zh: '用长肩带斜挎在身上的包。',
  },
  {
    id: 'clutch-bag', domain: 'bags', en: 'clutch bag', zh: '手拿包', enAliases: ['clutch purse', 'evening clutch'], zhAliases: ['手抓包'],
    note_en: 'A small bag without a shoulder strap that is held in the hand.',
    note_zh: '没有肩带、拿在手上的小包。',
  },
  {
    id: 'bag-feet', domain: 'bags', en: 'bag feet', zh: '底钉', enAliases: ['metal feet', 'base studs'], zhAliases: ['包底钉', '脚钉'],
    note_en: 'Small metal studs under a bag that keep the bottom off the ground.',
    note_zh: '装在包底的小金属钉，使包底不直接接触地面。',
  },
  {
    id: 'bar-tack', domain: 'bags', en: 'bar tack', zh: '打枣', enAliases: ['bartack', 'bar tacking'], zhAliases: ['套结', '打枣车'],
    note_en: 'A short dense row of stitches that strengthens a strap end or pocket corner; 打枣 is factory slang.',
    note_zh: '在肩带根部、袋口等受力处来回密缝加固，“打枣”是工厂行话。',
  },
  {
    id: 'topstitching', domain: 'bags', en: 'topstitching', zh: '明线', enAliases: ['topstitch', 'top stitching', 'visible stitching'], zhAliases: ['压明线', '面线车缝'],
    note_en: 'Stitching that shows on the outside, used to hold an edge flat and as decoration.',
    note_zh: '露在表面的车缝线，用来压平边缘或作装饰。',
  },
];

const HATS: GlossaryTerm[] = [
  {
    id: 'brim', domain: 'hats', en: 'brim', zh: '帽檐', enAliases: ['hat brim'], zhAliases: ['帽沿', '帽边'],
    note_en: 'The part that sticks out around a hat; on baseball caps factories also use 帽檐 for the front visor.',
    note_zh: '帽子向外伸出的边，棒球帽前面的帽舌工厂也常叫帽檐。',
  },
  {
    id: 'visor', domain: 'hats', en: 'cap visor', zh: '帽舌', enAliases: ['visor', 'cap bill', 'cap peak'], zhAliases: ['帽眉'],
    note_en: 'The stiff front piece of a baseball cap that shades the eyes.',
    note_zh: '棒球帽前面遮阳的硬片。',
  },
  {
    id: 'head-circumference', domain: 'hats', en: 'head circumference', zh: '帽围', enAliases: ['hat size', 'cap size', 'hat circumference'], zhAliases: ['头围'],
    note_en: 'The inside measurement around the hat in centimeters; most adult caps fit about 56 to 60 cm.',
    note_zh: '帽子内圈一周的长度，成人帽多为56至60厘米。',
  },
  {
    id: 'crown', domain: 'hats', en: 'hat crown', zh: '帽身', enAliases: ['crown', 'cap crown'], zhAliases: ['帽冠', '帽筒'],
    note_en: 'The part of the hat that covers the head, above the brim or visor.',
    note_zh: '帽檐以上、包住头部的部分。',
  },
  {
    id: 'adjustable-closure', domain: 'hats', en: 'adjustable closure', zh: '可调节扣',
    enAliases: ['back closure', 'adjustable buckle', 'adjustable strap', 'strapback'], zhAliases: ['后扣', '调节带', '可调节后扣'],
    note_en: 'The fastener at the back of a cap that changes its size, made of plastic snaps, a metal buckle or hook-and-loop tape.',
    note_zh: '帽子后面调节大小的扣，有塑料排扣、金属扣和魔术贴等。',
  },
  {
    id: 'snapback', domain: 'hats', en: 'snapback', zh: '塑料排扣', enAliases: ['snap closure', 'plastic snap closure'], zhAliases: ['塑料后扣'],
    note_en: 'A plastic back closure with a row of snaps, and also the name for caps that use it.',
    note_zh: '帽后一排按扣的塑料调节扣，英文也指使用这种扣的帽子。',
  },
  {
    id: 'fitted-cap', domain: 'hats', en: 'fitted cap', zh: '全封帽', enAliases: ['closed back cap'], zhAliases: ['封口帽', '全封口帽'],
    note_en: 'A cap with a closed back and no adjuster, so you must order it in several sizes.',
    note_zh: '后面封闭、不能调节的帽子，需要按尺码下单。',
  },
  {
    id: 'sweatband', domain: 'hats', en: 'sweatband', zh: '汗带', enAliases: ['sweat band', 'inner band'], zhAliases: ['吸汗带', '帽汗带'],
    note_en: 'The band inside the hat that touches the forehead and absorbs sweat.',
    note_zh: '帽子内侧贴着额头、用来吸汗的带子。',
  },
  {
    id: 'top-button', domain: 'hats', en: 'top button', zh: '顶扣', enAliases: ['squatchee', 'cap button'], zhAliases: ['帽顶扣', '顶珠'],
    note_en: 'The small covered button at the center top of a cap; it is decorative, not a fastener.',
    note_zh: '帽顶中央的包布小扣，起装饰和遮盖接缝作用。',
  },
  {
    id: 'vent-eyelet', domain: 'hats', en: 'ventilation eyelet', zh: '气眼', enAliases: ['vent hole', 'air hole', 'embroidered eyelet'], zhAliases: ['透气孔', '绣花气眼'],
    note_en: 'Small stitched or metal holes in the panels that let air through.',
    note_zh: '帽片上用于透气的小孔，有绣线的也有金属的。',
  },
  {
    id: 'structured-cap', domain: 'hats', en: 'structured cap', zh: '定型帽', enAliases: ['structured hat', 'structured crown'], zhAliases: ['硬顶', '硬顶帽', '硬衬帽'],
    note_en: 'The front panels have a stiff backing, so the cap keeps its shape when not worn.',
    note_zh: '前片加了硬衬，不戴时也能保持挺立的帽型。',
  },
  {
    id: 'unstructured-cap', domain: 'hats', en: 'unstructured cap', zh: '软顶帽', enAliases: ['unstructured hat', 'unstructured crown', 'dad hat', 'dad cap'], zhAliases: ['软顶', '无定型帽'],
    note_en: 'A cap without stiff backing, so it is soft and folds flat.',
    note_zh: '前片没有硬衬，帽身柔软、可以压平的帽子。',
  },
  {
    id: 'five-panel-cap', domain: 'hats', en: '5-panel cap', zh: '五片帽', enAliases: ['five panel cap', '5 panel', 'five panel'],
    note_en: 'A cap sewn from five pieces with a seamless front, which suits large printed logos.',
    note_zh: '由五片布拼成，前片没有中缝，适合大面积印标志。',
  },
  {
    id: 'six-panel-cap', domain: 'hats', en: '6-panel cap', zh: '六片帽', enAliases: ['six panel cap', '6 panel', 'six panel'],
    note_en: 'The classic baseball cap shape made from six pieces, with a seam down the center front.',
    note_zh: '由六片布拼成的经典棒球帽，前面正中有一条缝。',
  },
  {
    id: 'baseball-cap', domain: 'hats', en: 'baseball cap', zh: '棒球帽', enAliases: ['ball cap'], zhAliases: ['鸭舌帽'],
    note_en: 'A cap with a rounded crown and front visor; 鸭舌帽 is used loosely and can also mean a flat cap.',
    note_zh: '圆顶带前帽舌的帽子；“鸭舌帽”用法较宽，也可能指扁平的报童帽类。',
  },
  {
    id: 'trucker-cap', domain: 'hats', en: 'trucker cap', zh: '网帽', enAliases: ['trucker hat', 'mesh cap'], zhAliases: ['货车帽', '卡车帽'],
    note_en: 'A cap with a foam or fabric front and mesh at the back.',
    note_zh: '前片为海绵或布料、后片为网布的帽子。',
  },
  {
    id: 'bucket-hat', domain: 'hats', en: 'bucket hat', zh: '渔夫帽', enAliases: ['fisherman hat'], zhAliases: ['盆帽'],
    note_en: 'A soft hat with a short sloping brim all the way round.',
    note_zh: '四周有向下短帽檐的软帽。',
  },
  {
    id: 'beanie', domain: 'hats', en: 'beanie', zh: '针织帽', enAliases: ['knit hat', 'knit cap'], zhAliases: ['毛线帽', '冷帽'],
    note_en: 'A close-fitting knitted hat without a brim; 冷帽 means a hat for cold weather.',
    note_zh: '没有帽檐的贴头针织帽，也叫冷帽。',
  },
  {
    id: 'structured', domain: 'hats', en: 'structured', zh: '定型', enAliases: ['structured front', 'structured panel'],
    note_en: 'Built with a stiff backing so that it holds its shape; said of caps and also of bags.',
    note_zh: '内加硬衬、能保持形状，多用于帽子，也用于包袋，不能译成“结构化”。',
  },
  {
    id: 'unstructured', domain: 'hats', en: 'unstructured', zh: '无定型', enAliases: ['unstructured front', 'unlined front'], zhAliases: ['不定型'],
    note_en: 'Built without a stiff backing, so it is soft and gives way; the opposite of structured.',
    note_zh: '不加硬衬、手感柔软易变形，与“定型”相对，不能译成“非结构化”。',
  },
  {
    id: 'flat-brim', domain: 'hats', en: 'flat brim', zh: '平檐', enAliases: ['flat bill', 'flat visor', 'flat peak'], zhAliases: ['平沿', '平舌'],
    note_en: 'A cap visor that is left flat; a structured flat-brim cap is 定型平檐帽.',
    note_zh: '不弯曲的帽舌，带硬衬的款式叫定型平檐帽。',
  },
  {
    id: 'curved-brim', domain: 'hats', en: 'curved brim', zh: '弯檐', enAliases: ['curved bill', 'curved visor', 'curved peak'], zhAliases: ['弯沿', '弯舌'],
    note_en: 'A cap visor that is pressed into a bend, as on most baseball caps.',
    note_zh: '压成弧形的帽舌，多数棒球帽都是这种。',
  },
  {
    id: 'low-profile-cap', domain: 'hats', en: 'low-profile cap', zh: '浅顶帽', enAliases: ['low profile crown', 'low profile hat'], zhAliases: ['浅顶', '低帽型'],
    note_en: 'A cap with a shallow crown that sits close to the head.',
    note_zh: '帽身较浅、贴近头部的帽型。',
  },
  {
    id: 'mid-profile', domain: 'hats', en: 'mid profile', zh: '中帽型', enAliases: ['medium profile'],
    note_en: 'A cap crown of medium height, between shallow and high.',
    note_zh: '帽身高度居中的帽型。',
  },
  {
    id: 'high-profile-cap', domain: 'hats', en: 'high-profile cap', zh: '高顶帽', enAliases: ['high profile crown', 'high profile hat'], zhAliases: ['高顶', '高帽型'],
    note_en: 'A cap with a tall front that leaves room for a large logo.',
    note_zh: '前片较高的帽型，便于做大面积标志。',
  },
  {
    id: 'buckram', domain: 'hats', en: 'buckram', zh: '硬衬', enAliases: ['buckram backing', 'front stiffener'], zhAliases: ['帽衬'],
    note_en: 'The stiff mesh glued behind the front panels that makes a cap structured.',
    note_zh: '贴在帽子前片内侧的硬挺衬布，帽型靠它定型。',
  },
  {
    id: 'blank-cap', domain: 'hats', en: 'blank cap', zh: '光板帽', enAliases: ['blank hat'], zhAliases: ['空白帽'],
    note_en: 'A finished cap without any logo, ready to be decorated.',
    note_zh: '没有任何标志、可以再加工的成品帽。',
  },
];

const SHIRTS: GlossaryTerm[] = [
  {
    id: 't-shirt', domain: 'shirts', en: 'T-shirt', zh: 'T恤', enAliases: ['tee', 'tshirt', 'tee shirt'], zhAliases: ['T恤衫', '文化衫'],
    note_en: 'A knitted top without a collar; 文化衫 usually means a printed promotional T-shirt.',
    note_zh: '无领针织上衣，“文化衫”多指印图案的宣传T恤。',
  },
  {
    id: 'button-up-shirt', domain: 'shirts', en: 'button-up shirt', zh: '衬衫', enAliases: ['dress shirt', 'button down shirt', 'button up'], zhAliases: ['衬衣'],
    note_en: 'A woven shirt with a collar and full front buttons; plain English "shirt" can also mean a T-shirt, so confirm.',
    note_zh: '有领、前开扣的梭织上衣；英文shirt也可能指T恤，应确认。',
  },
  {
    id: 'collar', domain: 'shirts', en: 'collar', zh: '衣领', enAliases: ['shirt collar'], zhAliases: ['领子', '领型'],
    note_en: 'The part around the neck; state the style you want, such as spread, button-down or stand collar.',
    note_zh: '围绕颈部的部分，应说明领型，如八字领、扣领或立领。',
  },
  {
    id: 'placket', domain: 'shirts', en: 'placket', zh: '门襟', enAliases: ['button placket'], zhAliases: ['前襟'],
    note_en: 'The strip at the front opening where the buttons and buttonholes sit.',
    note_zh: '衣服前面开口处钉扣子和开扣眼的布条。',
  },
  {
    id: 'cuff', domain: 'shirts', en: 'cuff', zh: '袖口', enAliases: ['sleeve cuff'], zhAliases: ['克夫', '袖头'],
    note_en: 'The end of the sleeve; factories also say 克夫, which is the English word "cuff" written by sound.',
    note_zh: '袖子末端的部分，工厂也叫“克夫”，是英文cuff的音译。',
  },
  {
    id: 'ribbing', domain: 'shirts', en: 'rib knit', zh: '罗纹', enAliases: ['ribbing', 'ribbed collar', 'ribbed cuff'], zhAliases: ['螺纹'],
    note_en: 'Stretchy ridged fabric used for T-shirt necks and cuffs.',
    note_zh: '有弹性的条纹针织布，用于T恤领口和袖口。',
  },
  {
    id: 'fusible-interlining', domain: 'shirts', en: 'fusible interlining', zh: '粘合衬', enAliases: ['interlining', 'fusing'], zhAliases: ['粘衬', '衬布'],
    note_en: 'A hidden layer glued inside collars, cuffs and plackets to keep them firm; poor quality bubbles after washing.',
    note_zh: '烫粘在领子、袖口、门襟内的衬料，使其挺括，质量差洗后会起泡。',
  },
  {
    id: 'pattern-grading', domain: 'shirts', en: 'size grading', zh: '放码', enAliases: ['pattern grading', 'grading rule'], zhAliases: ['推码', '推档'],
    note_en: 'Scaling one approved pattern up and down to make the other sizes.',
    note_zh: '把确认好的一个尺码纸样放大或缩小成其他尺码。',
  },
  {
    id: 'size-chart', domain: 'shirts', en: 'size chart', zh: '尺码表', enAliases: ['size guide', 'measurement chart'], zhAliases: ['尺寸表'],
    note_en: 'A table of real measurements for each size; use it because Chinese sizes often run smaller than US or EU ones.',
    note_zh: '列出各尺码实际尺寸的表，国内尺码常比欧美偏小，应以尺寸为准。',
  },
  {
    id: 'one-size', domain: 'shirts', en: 'one size', zh: '均码', enAliases: ['one size fits all', 'free size'],
    note_en: 'The item is made in a single size only, so check its measurements before you buy.',
    note_zh: '只做一个尺码，购买前应查看具体尺寸。',
  },
  {
    id: 'fit', domain: 'shirts', en: 'garment fit', zh: '版型', zhAliases: ['板型'],
    note_en: 'The overall cut of the garment, such as slim, regular or oversized.',
    note_zh: '衣服整体的剪裁形状，如修身、常规或宽松。',
  },
  {
    id: 'garment-wash', domain: 'shirts', en: 'garment wash', zh: '成衣水洗', enAliases: ['garment washed', 'enzyme wash', 'stone wash'], zhAliases: ['水洗工艺', '酵素洗', '洗水'],
    note_en: 'Washing finished clothes at the factory for a softer or worn look, which also reduces later shrinkage.',
    note_zh: '成衣后在工厂水洗，使手感更软或做旧，也能减少之后的缩水。',
  },
  {
    id: 'pre-shrunk', domain: 'shirts', en: 'pre-shrunk', zh: '预缩', enAliases: ['preshrunk'], zhAliases: ['预缩处理'],
    note_en: 'The fabric was shrunk before cutting, so the finished shirt shrinks less but not zero.',
    note_zh: '裁剪前先让面料缩水，成衣之后缩水更小，但不是完全不缩。',
  },
  {
    id: 'overlock', domain: 'shirts', en: 'overlock stitch', zh: '锁边', enAliases: ['overlock', 'serged seam', 'overlocking'], zhAliases: ['拷边', '及骨'],
    note_en: 'Stitching that wraps the cut edge of fabric so it does not fray.',
    note_zh: '用线包住布边，防止散边。',
  },
  {
    id: 'regular-fit', domain: 'shirts', en: 'regular fit', zh: '常规版', enAliases: ['standard fit', 'classic fit'], zhAliases: ['标准版型', '常规版型'],
    note_en: 'A normal cut, neither tight nor loose.',
    note_zh: '不紧不松的普通版型。',
  },
  {
    id: 'slim-fit', domain: 'shirts', en: 'slim fit', zh: '修身版', enAliases: ['fitted cut'], zhAliases: ['修身版型', '修身款'],
    note_en: 'A narrow cut that follows the body.',
    note_zh: '贴合身形的窄版型。',
  },
  {
    id: 'oversized-fit', domain: 'shirts', en: 'oversized fit', zh: '宽松版', enAliases: ['oversize fit', 'relaxed fit', 'loose fit'], zhAliases: ['宽松版型', '宽松款', '廓形版'],
    note_en: 'A deliberately wide cut, not a larger size.',
    note_zh: '特意做宽的版型，不是把尺码加大。',
  },
  {
    id: 'crew-neck', domain: 'shirts', en: 'crew neck', zh: '圆领', enAliases: ['crewneck', 'round neck'], zhAliases: ['圆领口'],
    note_en: 'The plain round neckline of a T-shirt; it has nothing to do with a crew.',
    note_zh: 'T恤最常见的圆形领口，与船员无关。',
  },
  {
    id: 'drop-shoulder', domain: 'shirts', en: 'drop shoulder', zh: '落肩', enAliases: ['dropped shoulder'], zhAliases: ['落肩袖'],
    note_en: 'The sleeve seam sits below the shoulder, which gives a loose look.',
    note_zh: '袖缝低于肩点的做法，显得宽松。',
  },
  {
    id: 'yoke', domain: 'shirts', en: 'yoke', zh: '过肩', enAliases: ['shirt yoke', 'back yoke'], zhAliases: ['育克', '担干'],
    note_en: 'The panel across the shoulders of a shirt, above the back.',
    note_zh: '衬衫肩部横跨后背上方的拼片。',
  },
  {
    id: 'side-seam', domain: 'shirts', en: 'side seam', zh: '侧缝', enAliases: ['side seamed'], zhAliases: ['摆缝', '侧骨'],
    note_en: 'The seam down each side of the body; a shirt knitted as a tube has none.',
    note_zh: '衣身两侧的接缝，圆筒布做的T恤没有侧缝。',
  },
  {
    id: 'double-needle', domain: 'shirts', en: 'double-needle stitching', zh: '双针车线', enAliases: ['double needle', 'twin needle', 'double stitched hem'], zhAliases: ['双针'],
    note_en: 'Two parallel rows of stitching at hems and sleeves, which hold better than one.',
    note_zh: '下摆和袖口的两道平行线迹，比单针更牢。',
  },
  {
    id: 'heavyweight', domain: 'shirts', en: 'heavyweight', zh: '重磅', enAliases: ['heavy weight'], zhAliases: ['厚磅'],
    note_en: 'Fabric with a high weight per square meter, for example a T-shirt above about 220 gsm.',
    note_zh: '克重较高的面料，例如约220克以上的T恤。',
  },
];

const SHOES: GlossaryTerm[] = [
  {
    id: 'shoe-last', domain: 'shoes', en: 'shoe last', zh: '楦头', enAliases: ['shoe lasts', 'shoe form'], zhAliases: ['鞋楦', '楦型'],
    note_en: 'The foot-shaped form a shoe is built around, which decides its fit and toe shape; it has nothing to do with "final".',
    note_zh: '制鞋时使用的脚形模具，决定鞋的合脚度和鞋头形状。',
  },
  {
    id: 'outsole', domain: 'shoes', en: 'outsole', zh: '大底', enAliases: ['shoe sole', 'rubber sole'], zhAliases: ['鞋底', '外底'],
    note_en: 'The bottom layer of the shoe that touches the ground.',
    note_zh: '鞋子最下面与地面接触的一层。',
  },
  {
    id: 'midsole', domain: 'shoes', en: 'midsole', zh: '中底', zhAliases: ['中插'],
    note_en: 'The cushioning layer between outsole and foot; some factories use 中底 for the thin insole board, so confirm which part is meant.',
    note_zh: '大底与脚之间的缓震层；有些鞋厂的“中底”指中底板，应确认是哪个部件。',
  },
  {
    id: 'insole-board', domain: 'shoes', en: 'insole board', zh: '中底板', enAliases: ['lasting board'], zhAliases: ['中底布'],
    note_en: 'The thin firm base inside the shoe to which the upper is attached.',
    note_zh: '鞋内固定鞋面的薄硬底板。',
  },
  {
    id: 'insole', domain: 'shoes', en: 'insole', zh: '鞋垫', enAliases: ['sock liner', 'footbed'],
    note_en: 'The soft layer directly under the foot, often removable and a common place for a logo.',
    note_zh: '直接垫在脚下的软层，多数可取出，常印标志。',
  },
  {
    id: 'shoe-upper', domain: 'shoes', en: 'shoe upper', zh: '鞋面', enAliases: ['uppers', 'upper material'], zhAliases: ['帮面', '鞋帮'],
    note_en: 'Everything above the sole that covers the foot.',
    note_zh: '鞋底以上包住脚的部分。',
  },
  {
    id: 'toe-puff-counter', domain: 'shoes', en: 'toe puff and heel counter', zh: '港宝', enAliases: ['toe puff', 'heel counter', 'toe box stiffener'], zhAliases: ['前港宝', '后港宝', '定型片'],
    note_en: 'Hidden stiffeners in the toe and heel that keep the shoe in shape; the Chinese word is factory slang.',
    note_zh: '藏在鞋头和后跟里的定型材料，使鞋不塌陷，是鞋厂行话。',
  },
  {
    id: 'foxing', domain: 'shoes', en: 'foxing tape', zh: '围条', enAliases: ['foxing'], zhAliases: ['鞋围条'],
    note_en: 'The rubber strip around the side of a canvas sneaker where the sole meets the upper.',
    note_zh: '帆布鞋侧面包住鞋底与鞋面接缝的橡胶条。',
  },
  {
    id: 'cemented', domain: 'shoes', en: 'cemented construction', zh: '冷粘', enAliases: ['cement construction', 'cemented shoe', 'cold cement'], zhAliases: ['冷粘鞋', '冷粘工艺', '胶粘工艺'],
    note_en: 'The sole is glued to the upper, the most common and flexible method for sneakers.',
    note_zh: '用胶水把鞋底粘到鞋面，是运动休闲鞋最常见的工艺。',
  },
  {
    id: 'vulcanized', domain: 'shoes', en: 'vulcanized construction', zh: '硫化', enAliases: ['vulcanized', 'vulcanized shoe', 'vulcanised'], zhAliases: ['硫化鞋', '硫化工艺'],
    note_en: 'Rubber soles are bonded to canvas uppers by heat in an oven, as in classic skate and canvas shoes.',
    note_zh: '把橡胶底与帆布鞋面加热硫化结合，经典帆布鞋和板鞋多用。',
  },
  {
    id: 'goodyear-welt', domain: 'shoes', en: 'Goodyear welt', zh: '固特异', enAliases: ['Goodyear welted', 'welted construction'], zhAliases: ['固特异工艺', '沿条工艺'],
    note_en: 'A stitched construction for leather shoes that lets the sole be replaced; it costs more and is not about the tire brand.',
    note_zh: '皮鞋的沿条缝制工艺，可以换底，成本较高，与轮胎品牌无关。',
  },
  {
    id: 'shank', domain: 'shoes', en: 'shoe shank', zh: '勾心', enAliases: ['steel shank'], zhAliases: ['钩心', '鞋勾心'],
    note_en: 'A stiff strip inside the arch that supports the foot, important in heels and boots.',
    note_zh: '鞋腰内的硬支撑条，对高跟鞋和靴子很重要。',
  },
  {
    id: 'eva-foam', domain: 'shoes', en: 'EVA foam', zh: 'EVA发泡', enAliases: ['EVA sole', 'EVA midsole', 'EVA outsole'], zhAliases: ['EVA底', 'EVA大底', 'EVA中底'],
    note_en: 'A very light, soft foam for soles and slippers that wears down faster than rubber.',
    note_zh: '很轻很软的发泡材料，用于鞋底和拖鞋，耐磨性不如橡胶。',
  },
  {
    id: 'tpr-sole', domain: 'shoes', en: 'TPR sole', zh: 'TPR底', enAliases: ['TPR', 'thermoplastic rubber'], zhAliases: ['牛筋底'],
    note_en: 'A low-cost rubber-like plastic sole; 牛筋底 is a trade name for a look and is not made of beef tendon.',
    note_zh: '类似橡胶的低成本塑料鞋底，“牛筋底”只是俗称，并非牛筋制成。',
  },
  {
    id: 'upper-stitching', domain: 'shoes', en: 'upper stitching', zh: '针车', enAliases: ['closing room', 'stitching department'], zhAliases: ['针车工序'],
    note_en: 'The step where cut pieces are sewn into the shoe upper; it can also mean the sewing machine.',
    note_zh: '把裁好的部件车缝成鞋面的工序，也可指缝纫机。',
  },
  {
    id: 'sole-separation', domain: 'shoes', en: 'sole separation', zh: '开胶', enAliases: ['sole delamination', 'sole coming off', 'glue failure'], zhAliases: ['脱胶', '脱底'],
    note_en: 'The glue fails and the sole comes away from the upper, a major defect.',
    note_zh: '胶水失效导致鞋底与鞋面分离，属于严重缺陷。',
  },
  {
    id: 'size-assortment', domain: 'shoes', en: 'size assortment', zh: '配码', enAliases: ['size run', 'size ratio', 'size breakdown'], zhAliases: ['尺码配比', '混码'],
    note_en: 'How many pairs of each size are in a carton or order, for example 1-2-3-3-2-1.',
    note_zh: '一箱或一单中各尺码的数量搭配，例如1-2-3-3-2-1。',
  },
  {
    id: 'low-top', domain: 'shoes', en: 'low-top', zh: '低帮', enAliases: ['low cut shoe', 'low top sneaker'], zhAliases: ['低帮鞋'],
    note_en: 'A shoe whose upper ends below the ankle.',
    note_zh: '鞋帮在脚踝以下的鞋款。',
  },
  {
    id: 'high-top', domain: 'shoes', en: 'high-top', zh: '高帮', enAliases: ['high cut shoe', 'high top sneaker'], zhAliases: ['高帮鞋'],
    note_en: 'A shoe whose upper covers the ankle.',
    note_zh: '鞋帮包住脚踝的鞋款。',
  },
  {
    id: 'slip-on', domain: 'shoes', en: 'slip-on', zh: '一脚蹬', enAliases: ['slip on shoe', 'slip on sneaker'], zhAliases: ['套脚鞋', '懒人鞋'],
    note_en: 'A shoe without laces that you step into.',
    note_zh: '不用系鞋带、直接套脚的鞋款。',
  },
  {
    id: 'mule', domain: 'shoes', en: 'mule', zh: '穆勒鞋', enAliases: ['mule shoe', 'backless loafer'], zhAliases: ['半拖'],
    note_en: 'A shoe with a covered front and an open back.',
    note_zh: '前面包脚、后面敞开的鞋款。',
  },
  {
    id: 'toe-box', domain: 'shoes', en: 'toe box', zh: '鞋头', enAliases: ['toe area'], zhAliases: ['鞋头空间'],
    note_en: 'The front of the shoe around the toes; it is not a box and not packaging.',
    note_zh: '鞋子前端容纳脚趾的部分，不是包装盒。',
  },
  {
    id: 'toe-cap', domain: 'shoes', en: 'toe cap', zh: '包头', enAliases: ['toecap', 'rubber toe'], zhAliases: ['鞋包头', '橡胶包头'],
    note_en: 'A separate piece over the front of the shoe that protects it.',
    note_zh: '覆盖在鞋头上起保护作用的部件。',
  },
  {
    id: 'shoe-tongue', domain: 'shoes', en: 'shoe tongue', zh: '鞋舌', enAliases: ['padded tongue', 'tongue label'], zhAliases: ['鞋舌片'],
    note_en: 'The flap under the laces that protects the top of the foot.',
    note_zh: '鞋带下面保护脚背的部件。',
  },
  {
    id: 'vamp', domain: 'shoes', en: 'vamp', zh: '前帮面', enAliases: ['shoe vamp'], zhAliases: ['鞋前帮'],
    note_en: 'The front part of the shoe upper, over the toes and instep.',
    note_zh: '鞋面前部，覆盖脚趾和脚背。',
  },
  {
    id: 'tread-pattern', domain: 'shoes', en: 'tread pattern', zh: '底花', enAliases: ['outsole pattern', 'sole tread'], zhAliases: ['鞋底花纹', '大底花纹'],
    note_en: 'The raised pattern under the sole that gives grip.',
    note_zh: '鞋底凸起的防滑花纹。',
  },
  {
    id: 'wide-fit', domain: 'shoes', en: 'wide fit', zh: '宽楦', enAliases: ['wide width', 'wide last'], zhAliases: ['加宽楦'],
    note_en: 'A shoe made on a wider last, for broad feet.',
    note_zh: '用较宽的楦头做的鞋，适合脚宽的人。',
  },
  {
    id: 'true-to-size', domain: 'shoes', en: 'true to size', zh: '正码', enAliases: ['fits true to size'], zhAliases: ['标准码'],
    note_en: 'It fits as the usual size says, so buyers need not go up or down.',
    note_zh: '按平时的尺码购买即可，不偏大也不偏小。',
  },
];

const DECORATION: GlossaryTerm[] = [
  {
    id: 'screen-printing', domain: 'decoration', en: 'screen printing', zh: '丝印', enAliases: ['screen print', 'silk screen', 'silkscreen', 'silk screen printing', 'screen printed'], zhAliases: ['丝网印刷', '丝网印', '网印'],
    note_en: 'Ink pushed through a mesh screen, one screen per color; it is cheap in quantity and there is no silk involved.',
    note_zh: '油墨透过网版印刷，每色一块网版，数量大时便宜，与真丝无关。',
  },
  {
    id: 'heat-transfer', domain: 'decoration', en: 'heat transfer print', zh: '烫画', enAliases: ['heat transfer', 'heat press print', 'iron-on transfer'], zhAliases: ['热转印', '烫印图案'],
    note_en: 'A design printed on film and pressed onto the item with heat, good for small runs and many colors.',
    note_zh: '先把图案印在膜上再加热压到产品上，适合小批量和多色图案。',
  },
  {
    id: 'dtf', domain: 'decoration', en: 'DTF print', zh: '白墨烫画', enAliases: ['DTF', 'direct to film'], zhAliases: ['DTF烫画', '柯式烫画'],
    note_en: 'A digital print on film with a white ink base, then heat-pressed; it works on dark and light fabric.',
    note_zh: '在膜上数码打印并铺白墨后热压，深浅色面料都能用。',
  },
  {
    id: 'dtg', domain: 'decoration', en: 'DTG print', zh: '数码直喷', enAliases: ['DTG', 'direct to garment'], zhAliases: ['直喷', '数码直喷印花'],
    note_en: 'Ink is sprayed straight onto the garment like a printer, best on cotton and small quantities.',
    note_zh: '像打印机一样直接喷印在衣服上，适合棉料和小批量。',
  },
  {
    id: 'sublimation', domain: 'decoration', en: 'sublimation print', zh: '热升华', enAliases: ['sublimation', 'dye sublimation', 'sublimation printing'], zhAliases: ['热升华印花', '升华印花'],
    note_en: 'Heat turns dye into gas that enters the fiber, so you cannot feel the print; it works on light polyester only.',
    note_zh: '染料受热气化进入纤维，摸不到图案，只适合浅色涤纶。',
  },
  {
    id: 'all-over-print', domain: 'decoration', en: 'all-over print', zh: '满版印花', enAliases: ['allover print', 'full print'], zhAliases: ['满印', '满身印'],
    note_en: 'The pattern covers the whole item; it is usually printed on fabric before sewing.',
    note_zh: '图案布满整件产品，通常先印布再车缝。',
  },
  {
    id: 'embroidery', domain: 'decoration', en: 'embroidery', zh: '刺绣', enAliases: ['embroidered', 'embroidered logo'], zhAliases: ['绣花', '电脑绣花', '绣标'],
    note_en: 'The design is sewn with thread and priced by stitch count, so size and detail raise the cost.',
    note_zh: '用线绣出图案，按针数计价，图案越大越细越贵。',
  },
  {
    id: 'puff-embroidery', domain: 'decoration', en: '3D puff embroidery', zh: '立体绣', enAliases: ['3D embroidery', 'puff embroidery', 'raised embroidery'], zhAliases: ['立体绣花', '凸绣', '3D绣花'],
    note_en: 'Foam under the thread lifts the design, popular on caps but not suited to thin lines.',
    note_zh: '在绣线下垫海绵使图案凸起，常用于帽子，不适合太细的线条。',
  },
  {
    id: 'chenille-patch', domain: 'decoration', en: 'chenille embroidery', zh: '毛巾绣', enAliases: ['chenille patch', 'chenille', 'towel embroidery'],
    note_en: 'Fluffy loop embroidery like the letters on varsity jackets; the Chinese name says "towel" because of the texture.',
    note_zh: '表面呈毛圈状、像毛巾的绣花，常见于棒球外套字母。',
  },
  {
    id: 'applique', domain: 'decoration', en: 'appliqué', zh: '贴布绣', enAliases: ['applique embroidery'], zhAliases: ['贴布绣花'],
    note_en: 'A piece of fabric is sewn onto the item with stitched edges, which saves thread on large designs.',
    note_zh: '把布片贴上并绣边固定，大图案可以省绣线。',
  },
  {
    id: 'rubber-patch', domain: 'decoration', en: 'PVC rubber patch', zh: '胶章', enAliases: ['rubber patch', 'PVC patch', 'rubber logo', 'silicone patch'], zhAliases: ['PVC胶章', '软胶标', '硅胶标'],
    note_en: 'A soft molded badge with raised detail, sewn or stuck on; it normally needs a mold fee.',
    note_zh: '有立体感的软胶标牌，可车缝或粘贴，一般需要开模费。',
  },
  {
    id: 'leather-patch', domain: 'decoration', en: 'leather patch', zh: '皮标', enAliases: ['leather label', 'leather tag'], zhAliases: ['皮牌'],
    note_en: 'A small piece of real or faux leather carrying the logo, usually embossed or laser engraved.',
    note_zh: '带标志的真皮或仿皮小牌，多为压印或激光雕刻。',
  },
  {
    id: 'emboss', domain: 'decoration', en: 'embossing', zh: '压印', enAliases: ['emboss', 'embossed', 'deboss', 'debossed', 'debossing'], zhAliases: ['压纹', '击凹', '击凸', '压凹'],
    note_en: 'Pressing a design into material without ink; emboss is raised (击凸) and deboss is sunken (击凹), so say which you want.',
    note_zh: '不用油墨压出图案，凸起为击凸，凹下为击凹，应说明要哪一种。',
  },
  {
    id: 'foil-stamping', domain: 'decoration', en: 'foil stamping', zh: '烫金', enAliases: ['hot stamping', 'gold foil', 'foil print'], zhAliases: ['烫银'],
    note_en: 'Metallic foil pressed on with heat; it is a shiny film and contains no real gold.',
    note_zh: '用热压把金属色箔膜印上去，并不含真金。',
  },
  {
    id: 'woven-label', domain: 'decoration', en: 'woven label', zh: '织唛', enAliases: ['woven tag'], zhAliases: ['织标', '布标'],
    note_en: 'A small fabric label with the brand woven in; 唛 is factory slang for "mark" or label.',
    note_zh: '用纱线织出品牌的小布标，“唛”是mark的音译，即标签。',
  },
  {
    id: 'main-label', domain: 'decoration', en: 'neck label', zh: '主唛', enAliases: ['main label', 'brand label'], zhAliases: ['领标', '主标', '领唛'],
    note_en: 'The main brand label, usually inside the back of the neck or inside the bag.',
    note_zh: '主要的品牌标，通常在后领内侧或包内。',
  },
  {
    id: 'care-label', domain: 'decoration', en: 'care label', zh: '洗水唛', enAliases: ['wash label', 'washing label', 'care tag'], zhAliases: ['水洗唛', '水洗标', '洗标', '洗唛'],
    note_en: 'The sewn-in label with fiber content, washing symbols and country of origin, which many countries require by law.',
    note_zh: '缝在产品内的标签，写明成分、洗涤方法和产地，许多国家有法律要求。',
  },
];

const PACKAGING: GlossaryTerm[] = [
  {
    id: 'hang-tag', domain: 'packaging', en: 'hang tag', zh: '吊牌', enAliases: ['hangtag', 'swing tag'], zhAliases: ['吊卡'],
    note_en: 'The card tied to a product that shows brand, size and price.',
    note_zh: '挂在产品上的卡片，标明品牌、尺码和价格。',
  },
  {
    id: 'polybag', domain: 'packaging', en: 'polybag', zh: '胶袋', enAliases: ['poly bag', 'OPP bag', 'plastic bag'], zhAliases: ['OPP袋', '塑料袋', 'PE袋'],
    note_en: 'A clear plastic bag for each piece; some markets need a suffocation warning printed on it.',
    note_zh: '每件产品的透明塑料包装袋，部分市场要求印防窒息警告。',
  },
  {
    id: 'shoe-box', domain: 'packaging', en: 'shoe box', zh: '鞋盒', enAliases: ['shoebox'],
    note_en: 'The retail box for one pair; ask whether the price includes it and whether it can be printed.',
    note_zh: '装一双鞋的零售盒，应问清价格是否包含以及能否印刷。',
  },
  {
    id: 'color-box', domain: 'packaging', en: 'printed retail box', zh: '彩盒', enAliases: ['color box', 'gift box'], zhAliases: ['彩箱', '礼盒'],
    note_en: 'A box printed with your own design for shop display.',
    note_zh: '印有自家设计、用于零售展示的包装盒。',
  },
  {
    id: 'outer-carton', domain: 'packaging', en: 'outer carton', zh: '外箱', enAliases: ['master carton', 'export carton', 'shipping carton', 'carton'], zhAliases: ['纸箱', '大箱'],
    note_en: 'The strong cardboard box that holds many pieces for shipping.',
    note_zh: '运输时装多件产品的结实纸箱。',
  },
  {
    id: 'carton-spec', domain: 'packaging', en: 'carton specification', zh: '箱规', enAliases: ['carton size', 'carton dimension', 'packing specification'], zhAliases: ['装箱规格', '外箱尺寸'],
    note_en: 'Carton size, weight and pieces per carton, which you need to work out freight cost.',
    note_zh: '外箱尺寸、重量和每箱件数，用来计算运费。',
  },
  {
    id: 'packing-list', domain: 'packaging', en: 'packing list', zh: '装箱单', zhAliases: ['箱单'],
    note_en: 'The document that lists what is in each carton, with weights and sizes, used by customs.',
    note_zh: '列明每箱内容、重量和尺寸的单据，报关清关时使用。',
  },
  {
    id: 'shipping-mark', domain: 'packaging', en: 'shipping mark', zh: '唛头', enAliases: ['carton mark', 'carton marking'], zhAliases: ['箱唛', '正唛', '侧唛'],
    note_en: 'The text printed on cartons, such as buyer name, item number and carton number, so the warehouse can sort them.',
    note_zh: '印在外箱上的收货人、货号、箱号等信息，方便仓库识别。',
  },
  {
    id: 'tissue-paper', domain: 'packaging', en: 'tissue paper', zh: '拷贝纸', enAliases: ['wrapping tissue'], zhAliases: ['雪梨纸', '包装薄纸'],
    note_en: 'Thin paper used to wrap or fill bags and shoes; the Chinese name says "copy paper" but it is not for printers.',
    note_zh: '用来包裹或填充包和鞋的薄纸，不是复印用纸。',
  },
];

export const GLOSSARY: GlossaryTerm[] = [
  ...TRADE,
  ...PAYMENT,
  ...LOGISTICS,
  ...QUALITY,
  ...FABRIC,
  ...BAGS,
  ...HATS,
  ...SHIRTS,
  ...SHOES,
  ...DECORATION,
  ...PACKAGING,
];

/**
 * Longer phrases that contain a glossary term by accident. They take the characters and produce
 * no result, for example 收到付款 (payment received) contains 到付 (freight collect).
 */
const FALSE_FRIENDS = [
  // 大货, 做货, 现货, 期货, 尾货
  '大货车', '大货柜', '大货物', '大货轮', '大货架', '做货架',
  '出现货物', '出现货损', '出现货差', '出现货不', '发现货物', '发现货不', '发现货损',
  '长期货', '短期货', '近期货', '前期货', '后期货', '中期货', '定期货', '到期货', '延期货', '日期货', '周期货', '年尾货', '月尾货',
  // 定金, 订金, 到付, 月结, 版费
  '一定金额', '固定金额', '指定金额', '约定金额', '规定金额', '确定金额', '特定金额', '预订金额',
  '收到付款', '到付款', '月结束', '出版费',
  // 交期, 货代, 色卡, 色差, 里布, 中底, 港宝
  '提交期', '成交期', '货代表', '色卡片', '色卡其', '色卡扣', '色卡纸', '色卡通', '色卡车', '色差不多',
  '里布料', '里布置', '中底部', '中底色', '香港宝',
  // 定型: a design is final, or fabric is heat-set
  '款式定型', '已定型', '已经定型', '定型机', '热定型', '定型整理', '定型温度', '定型后',
  // 标准码, 正码, 包头, 明线, 低帮, 高帮, 半拖
  '标准码头', '修正码', '更正码', '包头市', '钱包头', '书包头', '背包头', '透明线', '说明线', '最低帮', '最高帮', '半拖车', '半拖挂',
  'white collar', 'blue collar', 'zip code', 'zip file', 'structured data', 'structured payment',
];

/** One spelling per word, so British text matches the American entries. */
const SPELLING: Record<string, string> = {
  colour: 'color', colours: 'colors', coloured: 'colored', colourfastness: 'colorfastness',
  mould: 'mold', moulds: 'molds', moulding: 'molding', fibre: 'fiber', fibres: 'fibers',
  metre: 'meter', metres: 'meters', microfibre: 'microfiber', grey: 'gray', customised: 'customized',
};

const HAN = /\p{Script=Han}/u;
/** Characters allowed between two words of one English term: "lead-time", "T/T", "lead  time". */
const WORD_GAP = /^[\s\-‐-―/'’]*$/;
/** Letters and digits are separate words, so "AQL2.5" and "FOB3.2" still match. */
const EN_WORD = /[a-z]+|\d+/g;
const URL_OR_EMAIL = /https?:\/\/[\x21-\x7e]+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gi;

function normalize(text: string): string {
  // NFKD turns full-width ＦＯＢ into FOB and splits accents, which are then dropped (appliqué).
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
}

function enKey(words: string[]): string {
  return words.map((word) => SPELLING[word] ?? word).join(' ');
}

/** Possible singular forms of an English key; only the last word of a term takes a plural. */
function singularKeys(key: string): string[] {
  if (!key.endsWith('s') || key.endsWith('ss')) return [];
  const lastWord = key.slice(key.lastIndexOf(' ') + 1);
  if (lastWord.length < 3) return [];
  const keys = [key.slice(0, -1)];
  if (key.endsWith('ies')) keys.push(`${key.slice(0, -3)}y`);
  if (/(?:s|x|z|ch|sh)es$/.test(key)) keys.push(key.slice(0, -2));
  return keys;
}

interface GlossaryIndex {
  /** null marks a false friend. */
  en: Map<string, GlossaryTerm | null>;
  enMaxWords: number;
  zh: Map<string, GlossaryTerm | null>;
  /** First character to the longest Chinese key that starts with it. */
  zhMaxLength: Map<string, number>;
}

function buildIndex(): GlossaryIndex {
  const index: GlossaryIndex = { en: new Map(), enMaxWords: 0, zh: new Map(), zhMaxLength: new Map() };
  const add = (surface: string, term: GlossaryTerm | null): void => {
    const text = normalize(surface);
    if (HAN.test(text)) {
      const first = text.charAt(0);
      index.zh.set(text, term);
      index.zhMaxLength.set(first, Math.max(index.zhMaxLength.get(first) ?? 0, text.length));
      return;
    }
    const words = text.match(EN_WORD) ?? [];
    index.en.set(enKey(words), term);
    index.enMaxWords = Math.max(index.enMaxWords, words.length);
  };
  for (const term of GLOSSARY) {
    for (const surface of [term.en, term.zh, ...(term.enAliases ?? []), ...(term.zhAliases ?? [])]) add(surface, term);
  }
  for (const phrase of FALSE_FRIENDS) add(phrase, null);
  return index;
}

let cachedIndex: GlossaryIndex | undefined;

interface Match {
  start: number;
  end: number;
  term: GlossaryTerm | null;
}

function collectEnglish(text: string, index: GlossaryIndex, matches: Match[]): void {
  const words = [...text.matchAll(EN_WORD)].map((m) => ({ text: m[0], start: m.index, end: m.index + m[0].length }));
  for (let i = 0; i < words.length; i++) {
    const phrase: string[] = [];
    for (let j = i; j < words.length && j - i < index.enMaxWords; j++) {
      const word = words[j]!;
      if (j > i && !WORD_GAP.test(text.slice(words[j - 1]!.end, word.start))) break;
      phrase.push(word.text);
      const key = enKey(phrase);
      const hit = [key, ...singularKeys(key)].find((candidate) => index.en.has(candidate));
      if (hit !== undefined) matches.push({ start: words[i]!.start, end: word.end, term: index.en.get(hit) ?? null });
    }
  }
}

function collectChinese(text: string, index: GlossaryIndex, matches: Match[]): void {
  for (let start = 0; start < text.length; start++) {
    const maxLength = index.zhMaxLength.get(text.charAt(start)) ?? 0;
    for (let length = Math.min(maxLength, text.length - start); length >= 2; length--) {
      const term = index.zh.get(text.slice(start, start + length));
      if (term !== undefined) matches.push({ start, end: start + length, term });
    }
  }
}

/**
 * Glossary terms used in a message, in either language. The longest match wins where matches
 * overlap (不含税 does not also return 含税), results come longest first, and each term appears once.
 * Time grows with the length of the text, not with the size of the glossary.
 */
export function findGlossaryTerms(text: string, limit = 20): GlossaryTerm[] {
  if (!text || !(limit > 0)) return [];
  const index = (cachedIndex ??= buildIndex());
  const source = normalize(text.replace(URL_OR_EMAIL, ' | '));

  const matches: Match[] = [];
  collectEnglish(source, index, matches);
  collectChinese(source, index, matches);
  matches.sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start);

  const taken = new Uint8Array(source.length);
  const found = new Set<GlossaryTerm>();
  for (const { start, end, term } of matches) {
    // Longer matches were placed first, so an overlap always covers one end of this match.
    if (taken[start] || taken[end - 1]) continue;
    taken.fill(1, start, end);
    if (term) found.add(term);
    if (found.size >= limit) break;
  }
  return [...found];
}
