import { Inject, Injectable, Logger } from '@nestjs/common';
import type { z } from 'zod';
import { ENV, type Env } from '../core/env.js';
import { AppError } from '../core/errors.js';
import { sha256 } from '../core/ids.js';
import { PrismaService } from '../core/prisma.js';
import { RedisService } from '../core/redis.js';
import { AI_PROVIDER, AiProviderError, type AiProvider, type AiUsageCount } from './provider.js';

/** Who caused the call, for limits and the usage report. */
export interface AiActor { userId?: string | null; orgId?: string | null }
export type AiFeature = 'translate' | 'assist' | 'listing' | 'search' | 'image';

const RESERVE_MICROS = { text: 20_000, image: 90_000 };
const PER_ORG: Record<AiFeature, { max: number; seconds: number }> = {
  translate: { max: 120, seconds: 60 }, assist: { max: 20, seconds: 60 }, listing: { max: 10, seconds: 60 }, search: { max: 20, seconds: 60 }, image: { max: 20, seconds: 3600 },
};

/**
 * The only door to the AI vendor. Every call is limited per company, counted against the daily
 * budget before it runs, and written to the usage table after.
 */
@Injectable()
export class AiService {
  private readonly log = new Logger('AI');
  constructor(@Inject(AI_PROVIDER) private readonly provider: AiProvider | null, @Inject(ENV) private readonly env: Env, private readonly redis: RedisService, private readonly prisma: PrismaService) {}

  get available() { return this.provider !== null; }

  structured<T>(req: { feature: AiFeature; name: string; schema: z.ZodType<T>; system: string; user: string; actor: AiActor; strong?: boolean; maxOutputTokens?: number; timeoutMs?: number }): Promise<T> {
    const model = req.strong ? this.env.AI_ASSIST_MODEL : this.env.AI_TRANSLATE_MODEL;
    return this.run(req.feature, model, req.actor, RESERVE_MICROS.text, async (p, safetyId) => {
      const r = await p.structured({
        model, effort: req.strong ? 'low' : 'none', name: req.name, schema: req.schema, system: req.system, user: req.user,
        maxOutputTokens: req.maxOutputTokens ?? 8000, timeoutMs: req.timeoutMs ?? (req.strong ? 60_000 : 20_000), safetyId,
      });
      return { value: r.data, usage: r.usage, images: 0 };
    });
  }

  image(req: { prompt: string; references: { data: Buffer; mime: string }[]; actor: AiActor }): Promise<{ data: Buffer; mime: string }> {
    const model = this.env.AI_IMAGE_MODEL;
    return this.run('image', model, req.actor, RESERVE_MICROS.image, async (p, safetyId) => {
      const r = await p.image({ model, quality: this.env.AI_IMAGE_QUALITY, prompt: req.prompt, references: req.references, safetyId });
      return { value: { data: r.data, mime: r.mime }, usage: r.usage, images: 1 };
    });
  }

  private budgetKey() { return this.redis.key('ai-spend', new Date().toISOString().slice(0, 10)); }
  async spentTodayMicros() { return Number((await this.redis.client.get(this.budgetKey())) ?? 0); }

  private async run<T>(feature: AiFeature, model: string, actor: AiActor, reserve: number, call: (p: AiProvider, safetyId?: string) => Promise<{ value: T; usage: AiUsageCount; images: number }>): Promise<T> {
    if (!this.provider) throw new AppError('AI_UNAVAILABLE', 'No AI key is configured');
    const subject = actor.orgId ?? actor.userId ?? 'anonymous';
    await this.redis.limit(`ai-${feature}`, subject, PER_ORG[feature].max, PER_ORG[feature].seconds);

    // Reserve first, settle after: many calls at once cannot slip past the cap together.
    const key = this.budgetKey();
    const spent = await this.redis.client.incrby(key, reserve);
    await this.redis.client.expire(key, 172_800);
    if (spent > this.env.AI_DAILY_BUDGET_USD * 1_000_000) {
      await this.redis.client.decrby(key, reserve);
      throw new AppError('AI_BUDGET_REACHED', 'Daily AI budget reached');
    }
    const started = Date.now();
    // Until we learn the real cost, assume the reserved amount was spent.
    let cost = reserve;
    let usage: AiUsageCount | null = null;
    let images = 0;
    let ok = false;
    try {
      const r = await call(this.provider, actor.userId ? sha256(`zelo:${actor.userId}`) : undefined);
      usage = r.usage; images = r.images; cost = r.usage.costMicros; ok = true;
      return r.value;
    } catch (e) {
      if (!(e instanceof AiProviderError)) throw e;
      cost = e.cost ?? reserve;
      this.log.warn(`${feature} ${model}: ${e.kind} ${e.message}`);
      throw new AppError(e.kind === 'REFUSED' ? 'AI_REFUSED' : e.kind === 'CONFIG' ? 'AI_UNAVAILABLE' : 'AI_FAILED', 'AI request failed');
    } finally {
      await this.redis.client.incrby(key, cost - reserve).catch(() => undefined);
      await this.prisma.aiUsage
        .create({ data: { feature, model, userId: actor.userId, orgId: actor.orgId, ok, images, latencyMs: Date.now() - started, inputTokens: usage?.inputTokens ?? 0, outputTokens: usage?.outputTokens ?? 0, costMicros: cost } })
        .catch((e: Error) => this.log.warn(e.message));
    }
  }
}
