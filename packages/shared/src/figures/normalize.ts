/**
 * Folds full-width, traditional and formal characters to one form. Every replacement is one
 * UTF-16 unit for one UTF-16 unit, so indexes into the result are indexes into the original.
 */
const FOLD: Record<string, string> = {
  '￥': '¥', '￡': '£', '～': '~', '〜': '~', '∼': '~', '−': '-', '‐': '-', '‑': '-', '‒': '-', '–': '-', '—': '-', '―': '-',
  '×': 'x', '✕': 'x', '╳': 'x', '＊': '*', '\u00a0': ' ', '\u3000': ' ', '\u2009': ' ', '\u202f': ' ', '’': "'", '﹪': '%',
  '萬': '万', '億': '亿', '兩': '两', '個': '个', '塊': '块', '錢': '钱', '條': '条', '雙': '双', '頂': '顶', '號': '号',
  '週': '周', '鐘': '钟', '點': '点', '釐': '厘', '寬': '宽', '長': '长', '種': '种', '張': '张', '幣': '币', '歐': '欧',
  '鎊': '镑', '噸': '吨', '層': '层', '時': '时', '間': '间', '圓': '元', '圆': '元', '幾': '几', '數': '数', '開': '开',
  '這': '这', '過': '过', '後': '后', '內': '内', '來': '来', '餘': '余', '貳': '贰', '陸': '陆', '參': '叁', '紙': '纸',
  '箱': '箱', '碼': '码', '對': '对', '禮': '礼', '價': '价', '銷': '销', '貨': '货', '發': '发', '樣': '样',
};

const FORMAL: Record<string, string> = {
  壹: '一', 贰: '二', 叁: '三', 肆: '四', 伍: '五', 陆: '六', 柒: '七', 捌: '八', 玖: '九', 拾: '十', 佰: '百', 仟: '千',
};

const isFullDigit = (c: number): boolean => c >= 0xff10 && c <= 0xff19;

export function normalize(text: string): string {
  const out = new Array<string>(text.length);
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    const ch = text.charAt(i);
    if (c < 0x80) {
      out[i] = ch;
    } else if (c === 0xff0c) {
      // A full-width comma is punctuation, unless it sits inside full-width digits: １５，０００.
      out[i] = isFullDigit(text.charCodeAt(i - 1)) && isFullDigit(text.charCodeAt(i + 1)) ? ',' : ch;
    } else {
      const fold = FOLD[ch];
      if (fold !== undefined) out[i] = fold;
      else if (c >= 0xff01 && c <= 0xff5e) out[i] = String.fromCharCode(c - 0xfee0);
      else out[i] = ch;
    }
  }
  // Formal numerals only inside a run, so that 大陆 (mainland) is left alone.
  return out.join('').replace(/[壹贰叁肆伍陆柒捌玖拾佰仟万亿零]{2,}/g, (run) =>
    (run.match(/[壹贰叁肆伍陆柒捌玖拾佰仟]/g) ?? []).length >= 2
      ? run.replace(/[壹贰叁肆伍陆柒捌玖拾佰仟]/g, (c) => FORMAL[c] ?? c)
      : run,
  );
}
