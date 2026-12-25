import sharp from 'sharp';
import { AiProviderError, type AiProvider, type ImageRequest, type StructuredRequest } from './provider.js';

/**
 * Stands in for the real service in automated tests; refused in production (see env.ts).
 * Tests can queue exact answers with `next`, or put a marker word in a message:
 * AI-DOWN fails, AI-WRONG-NUMBER corrupts every number, and AI-DRAW(name: look) is a described product.
 */
export class FakeAiProvider implements AiProvider {
  readonly calls: { name: string; system: string; user: string }[] = [];
  private readonly answers = new Map<string, unknown[]>();
  next(name: string, answer: unknown) { this.answers.set(name, [...(this.answers.get(name) ?? []), answer]); }

  async structured<T>(req: StructuredRequest<T>) {
    this.calls.push({ name: req.name, system: req.system, user: req.user });
    const usage = { inputTokens: 100, cachedTokens: 0, outputTokens: 20, costMicros: 20 };
    const queued = this.answers.get(req.name)?.shift();
    if (queued instanceof Error) throw queued;
    if (queued !== undefined) return { data: req.schema.parse(queued), usage };
    if (req.name === 'translation') {
      const text = (JSON.parse(req.user) as { message: string }).message;
      if (text.includes('AI-DOWN')) throw new AiProviderError('FAILED', 'fake outage');
      const out = text.includes('AI-WRONG-NUMBER') ? text.replace(/\d+/g, (d) => `${d}0`) : text;
      return { data: req.schema.parse({ translation: `[translated] ${out}` }), usage };
    }
    if (req.name === 'auto_picture') return { data: req.schema.parse({ draw: fakePictures(req.user) }), usage };
    throw new AiProviderError('FAILED', `No fake answer queued for ${req.name}`);
  }
  async image(req: ImageRequest) {
    this.calls.push({ name: 'image', system: '', user: req.prompt });
    if (req.prompt.includes('AI-DOWN')) throw new AiProviderError('FAILED', 'fake outage');
    const data = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#16305c' } }).webp().toBuffer();
    return { data, mime: 'image/webp', usage: { inputTokens: 50, cachedTokens: 0, outputTokens: 1000, costMicros: 30_000 } };
  }
}

/** Draws a marked product once, and again when the last mark for the same name says something else. */
function fakePictures(prompt: string) {
  const lines = (tag: string) => (new RegExp(`<${tag}>\\n([^]*?)\\n</${tag}>`).exec(prompt)?.[1] ?? '').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown>);
  const marks = lines('conversation').flatMap((m) => [...String(m.text).matchAll(/AI-DRAW\(([^:)]+): ([^)]+)\)/g)].map((x) => ({ title: x[1]!, look: x[2]!, seq: Number(m.seq) })));
  const last = marks.at(-1);
  if (!last) return [];
  const known = lines('pictures_so_far').find((p) => p.title === last.title) as { picture: number; drawn_from: string[]; could_not_be_drawn?: string[] } | undefined;
  if (known && (known.drawn_from.at(-1) === last.look || known.could_not_be_drawn?.includes(last.look))) return [];
  return [{ picture: known?.picture ?? null, title: last.title, description: last.look, references: lines('attached_pictures').map((a) => Number(a.seq)), because: last.seq }];
}
