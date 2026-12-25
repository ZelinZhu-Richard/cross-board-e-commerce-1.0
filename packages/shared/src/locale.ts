/** Languages people can use Zelo in. Add one here, then add its message file and glossary column. */
export const LOCALES = ['en', 'zh'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'en';

export const LOCALE_META: Record<Locale, { bcp47: string; label: string; promptName: string }> = {
  en: { bcp47: 'en', label: 'English', promptName: 'English' },
  zh: { bcp47: 'zh-Hans', label: '简体中文', promptName: 'Simplified Chinese' },
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

/** Capital letters that are the same in every language: trade terms, units, sizes, materials, papers. Not words to translate. */
const CODES = new Set((
  'FOB CIF EXW DAP DDP DDU FCA CFR CNF CPT CIP FAS MOQ SKU PCS PC PRS SET SETS OEM ODM OBM USD CNY RMB EUR GBP HKD JPY AUD CAD PO PI CI BL LC TT DP DA HS ETA ETD FCL LCL COD VAT CBM GSM KG KGS CM MM OZ FT YD YDS LB LBS XS XL XXL XXXL ' +
  'PU PVC EVA TPU TPR PP PE PET RPET BOPP ABS AQL QC QA ISO BSCI SGS CE GOTS GRS OEKO TEX REACH CPSIA UPS DHL EMS TNT FBA EAN UPC USB RGB CMYK PMS TCX TPX TPG PDF PNG JPG JPEG PSD DOC DOCX XLS XLSX DTF DTG LOGO VIP REF ID OK USA EU UK PANTONE'
).split(' '));
/** Words that hold an English sentence together. A product name dropped into a Chinese sentence has none of them, so greetings (Hello Kitty) and small words (The North Face) are left out. */
const EN_FRAME = /^(?:i|we|you|he|she|they|it|my|our|your|their|this|that|these|those|is|are|am|was|were|be|been|do|does|did|don|can|could|will|would|shall|should|may|might|must|have|has|had|need|want|please|pls|send|get|give|let|confirm|quote|check|how|what|when|where|why|which|who|if|not|thanks|thank|sorry)$/i;
/** The same for Chinese. Greetings do not count: people who write no Chinese use them too. */
const ZH_FRAME = /我|你|您|他|她|们|这|那|哪|要|是|有|吗|呢|吧|的|了|请|可以|能|会|想|多少|什么|怎么|不|没|给|把|被|就|都|也|还|跟|和|用|改|发|寄|报价|做|起订|确认/u;
/** Short words in capitals that are words and not codes. Longer ones are recognised by their length. */
const SHORT = /^(?:YES|NO|HI|BYE|HEY|WE|YOU|HE|SHE|IT|IS|ARE|AM|WAS|DO|DID|CAN|MAY|THE|AND|BUT|FOR|NOT|HOW|WHY|WHO|IF|TO|OF|IN|ON|AT|MY|OUR|ALL|ANY|NOW|NEW|ASK|BUY|PAY|GET|LET|SEE|ONE|TWO|SIX|TEN|BAG|CAP|HAT|RED|BIG|TOO|PLS|THX)$/;

/** Words among the text in capitals. Anything with a digit in it, or without a vowel, is a style number or an abbreviation. */
function capitalWords(text: string): string[] {
  return (text.replace(/\bNO\.?\s*(?=[#\d])/g, ' ').match(/[A-Za-z\d][A-Za-z\d_'’-]*/g) ?? [])
    .filter((token) => !/\d|_/.test(token))
    .flatMap((token) => token.split(/['’-]/))
    .filter((w) => /^[A-Z]{2,}$/.test(w) && !CODES.has(w) && (SHORT.test(w) || (w.length > 3 && /[AEIOUY]/.test(w))));
}

/**
 * Cheap, deterministic language detection for chat messages. Returns null when the text
 * has no words to translate (only digits, codes, emoji or links).
 */
export function detectLocale(text: string): Locale | null {
  const stripped = text.replace(/https?:\/\/\S+/g, ' ').replace(/\S+@\S+\.\S+/g, ' ');
  const han = (stripped.match(/\p{Script=Han}/gu) ?? []).length;
  const small = (stripped.match(/[A-Za-z]{2,}/g) ?? []).filter((w) => !/^[A-Z]{2,}$/.test(w));
  // Beside other words, capitals are nearly always codes and names. On their own, or in a sentence, they are somebody writing in capitals.
  const capitals = capitalWords(stripped);
  const words = (han === 0 && small.length === 0) || capitals.some((w) => EN_FRAME.test(w)) ? [...small, ...capitals] : small;
  if (han === 0) return words.length ? 'en' : null;
  if (words.length === 0) return 'zh';
  // In a mixed text the language of the sentence decides, not that of the names in it: 我要这个 tote bag with zipper is Chinese.
  const english = words.some((w) => EN_FRAME.test(w));
  const chinese = han > 1 && ZH_FRAME.test(stripped.replace(/[你您]们?好|谢谢[你您]?|多谢|辛苦了/gu, ' '));
  if (chinese !== english) return chinese ? 'zh' : words.length > 1 || han === 1 ? 'en' : 'zh';
  // Both or neither: one Chinese character carries about half the content of an English word or more. Leaning to Chinese is
  // the safer mistake, because a reader of English can make out nothing of it.
  return (chinese ? han * 2 : han) >= words.length ? 'zh' : 'en';
}
