import OpenAI, { APIConnectionError, APIError, AuthenticationError, NotFoundError, PermissionDeniedError, RateLimitError, toFile } from 'openai';
import { zodTextFormat } from 'openai/helpers/zod';
import { AiProviderError, type AiProvider, type AiUsageCount, type ImageRequest, type StructuredRequest } from './provider.js';

/** US dollars per million tokens. Unknown models are billed at the dearest rate so the cap errs on the safe side. */
const PRICES: Record<string, { in: number; cached: number; out: number }> = {
  'gpt-6-luna': { in: 0.1, cached: 0.01, out: 0.5 },
  'gpt-6.1-terra': { in: 1, cached: 0.05, out: 5 },
  'gpt-6.2-sol': { in: 2, cached: 0.1, out: 10 },
  'gpt-6.3-astra': { in: 8, cached: 0.4, out: 40 },
};
const DEAREST = { in: 8, cached: 0.4, out: 40 };
const IMAGE_PRICE = { textIn: 5, imageIn: 8, out: 30 };

export class OpenAiProvider implements AiProvider {
  private readonly client: OpenAI;
  constructor(apiKey: string, baseURL?: string) {
    this.client = new OpenAI({ apiKey, baseURL: baseURL || undefined, maxRetries: 1, timeout: 30_000 });
  }

  async structured<T>(req: StructuredRequest<T>) {
    try {
      const res = await this.client.responses.parse(
        {
          model: req.model,
          reasoning: { effort: req.effort },
          // Private conversations: never keep them on the provider's side.
          store: false,
          max_output_tokens: req.maxOutputTokens,
          safety_identifier: req.safetyId,
          input: [{ role: 'developer', content: req.system }, { role: 'user', content: req.user }],
          text: { format: zodTextFormat(req.schema, req.name) },
        },
        { timeout: req.timeoutMs },
      );
      const usage = this.textUsage(req.model, res.usage);
      const billed = res.usage ? usage.costMicros : null;
      if (res.status !== 'completed') {
        const reason = res.incomplete_details?.reason ?? res.error?.code ?? res.status ?? 'unknown';
        throw new AiProviderError(reason === 'content_filter' ? 'REFUSED' : 'FAILED', `response ${reason}`, billed);
      }
      for (const item of res.output) {
        if (item.type === 'message') for (const c of item.content) if (c.type === 'refusal') throw new AiProviderError('REFUSED', 'model refusal', billed);
      }
      if (!res.output_parsed) throw new AiProviderError('FAILED', 'no parsed output', billed);
      return { data: res.output_parsed as T, usage };
    } catch (e) {
      throw this.explain(e);
    }
  }

  private textUsage(model: string, u: { input_tokens: number; output_tokens: number; input_tokens_details?: { cached_tokens?: number } } | undefined | null): AiUsageCount {
    const p = PRICES[model] ?? DEAREST;
    const input = u?.input_tokens ?? 0;
    const cached = u?.input_tokens_details?.cached_tokens ?? 0;
    const output = u?.output_tokens ?? 0;
    return { inputTokens: input, cachedTokens: cached, outputTokens: output, costMicros: Math.ceil((input - cached) * p.in + cached * p.cached + output * p.out) };
  }

  async image(req: ImageRequest) {
    const common = { model: req.model, prompt: req.prompt, size: '1024x1024' as const, quality: req.quality, output_format: 'webp' as const, moderation: 'auto' as const, safety_identifier: req.safetyId };
    try {
      const res = req.references.length
        ? await this.client.images.edit({ ...common, image: await Promise.all(req.references.map((r, i) => toFile(r.data, `reference-${i}.${r.mime.split('/')[1]}`, { type: r.mime }))) }, { timeout: 180_000, maxRetries: 0 })
        : await this.client.images.generate({ ...common, n: 1 }, { timeout: 180_000, maxRetries: 0 });
      const b64 = res.data?.[0]?.b64_json;
      if (!b64) throw new AiProviderError('FAILED', 'No image returned');
      const u = res.usage;
      const imageIn = u?.input_tokens_details?.image_tokens ?? 0;
      const textIn = u?.input_tokens_details?.text_tokens ?? 0;
      const out = u?.output_tokens ?? 0;
      const costMicros = u ? Math.ceil(textIn * IMAGE_PRICE.textIn + imageIn * IMAGE_PRICE.imageIn + out * IMAGE_PRICE.out) : 60_000;
      return { data: Buffer.from(b64, 'base64'), mime: 'image/webp', usage: { inputTokens: u?.input_tokens ?? 0, cachedTokens: 0, outputTokens: out, costMicros } };
    } catch (e) {
      throw this.explain(e);
    }
  }

  private explain(e: unknown): AiProviderError {
    if (e instanceof AiProviderError) return e;
    if (e instanceof AuthenticationError || e instanceof PermissionDeniedError || e instanceof NotFoundError) return new AiProviderError('CONFIG', `${e.status} ${e.code ?? ''}`, 0);
    if (e instanceof RateLimitError) {
      // Out of credit also arrives as 429, and waiting will not fix it.
      const billing = /exhausted|limit_exceeded$/.test(e.code ?? '') && e.code !== 'rate_limit_exceeded' || e.type === 'insufficient_quota';
      return new AiProviderError(billing ? 'CONFIG' : 'BUSY', e.code ?? 'rate limited', 0);
    }
    if (e instanceof APIConnectionError) return new AiProviderError('BUSY', 'connection problem');
    if (e instanceof APIError) return new AiProviderError(e.code === 'moderation_blocked' ? 'REFUSED' : 'FAILED', `${e.status} ${e.code ?? ''}`);
    // Parser errors can quote the model's answer, so only the kind of error is kept.
    return new AiProviderError('FAILED', e instanceof Error ? e.name : 'unknown');
  }
}
