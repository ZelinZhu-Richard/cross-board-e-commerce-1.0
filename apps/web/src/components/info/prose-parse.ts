export type Inline = { kind: 'text'; text: string } | { kind: 'link'; text: string; href: string } | { kind: 'gap'; text: string };
export type Block = { kind: 'p'; items: Inline[] } | { kind: 'ul'; items: Inline[][] };

/** [[to be filled in]] or [words](/path). Only addresses on this site are links. */
const TOKEN = /\[\[(.+?)\]\]|\[([^\][]+)\]\((\/[^\s)]*)\)/g;

export function parseInline(line: string): Inline[] {
  const out: Inline[] = [];
  let at = 0;
  for (const m of line.matchAll(TOKEN)) {
    if (m.index > at) out.push({ kind: 'text', text: line.slice(at, m.index) });
    out.push(m[1] !== undefined ? { kind: 'gap', text: m[1] } : { kind: 'link', text: m[2]!, href: m[3]! });
    at = m.index + m[0].length;
  }
  if (at < line.length) out.push({ kind: 'text', text: line.slice(at) });
  return out;
}

/** One paragraph per line. Lines that start with "- " next to each other become one list. */
export function parseProse(text: string): Block[] {
  const blocks: Block[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (!line.startsWith('- ')) { blocks.push({ kind: 'p', items: parseInline(line) }); continue; }
    const last = blocks.at(-1);
    const item = parseInline(line.slice(2));
    if (last?.kind === 'ul') last.items.push(item); else blocks.push({ kind: 'ul', items: [item] });
  }
  return blocks;
}

/** The words alone, for searching. */
export const plainText = (text: string) => parseProse(text).flatMap((b) => (b.kind === 'p' ? b.items : b.items.flat())).map((i) => i.text).join(' ');
