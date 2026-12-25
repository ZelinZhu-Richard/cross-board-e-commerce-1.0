import sharp from 'sharp';
import { AiProviderError, type AiProvider, type ImageRequest, type StructuredRequest } from './provider.js';

/**
 * Stands in for the real service in automated tests; refused in production (see env.ts).
 * Tests can queue exact answers with `next`, or put a marker word in a message:
 * AI-DOWN fails, AI-WRONG-NUMBER corrupts every number.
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
      const text = /<message>\n([\s\S]*)\n<\/message>/.exec(req.user)?.[1] ?? '';
      if (text.includes('AI-DOWN')) throw new AiProviderError('FAILED', 'fake outage');
      const out = text.includes('AI-WRONG-NUMBER') ? text.replace(/\d+/g, (d) => `${d}0`) : text;
      return { data: req.schema.parse({ translation: `[translated] ${out}` }), usage };
    }
    throw new AiProviderError('FAILED', `No fake answer queued for ${req.name}`);
  }
  async image(req: ImageRequest) {
    this.calls.push({ name: 'image', system: '', user: req.prompt });
    if (req.prompt.includes('AI-DOWN')) throw new AiProviderError('FAILED', 'fake outage');
    const data = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#16305c' } }).webp().toBuffer();
    return { data, mime: 'image/webp', usage: { inputTokens: 50, cachedTokens: 0, outputTokens: 1000, costMicros: 30_000 } };
  }
}
