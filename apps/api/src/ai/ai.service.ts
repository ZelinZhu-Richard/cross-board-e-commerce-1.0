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
export type AiFeature = 'translate' | 'assist' | 'listing' | 'search' | 'image' | /** Reads along in a chat to see whether a picture is due. */ 'watch';

interface Pot { key: string; cap: number; code: 'AI_BUDGET_REACHED' | 'AI_COMPANY_LIMIT'; atLeastOne?: boolean }
const subjectOf = (actor: AiActor) => actor.orgId ?? actor.userId ?? 'anonymous';

/** `reading` is a whole chat with the cheap model: longer than a message to translate. */
const RESERVE_MICROS = { quick: 4_000, reading: 8_000, strong: 20_000, image: 90_000 };
/** Companies less than a day old share this part of the budget, so a row of fresh accounts cannot use it all up. */
const NEWCOMERS_PART = 0.5;
const DAY = 86_400_000;
/** `history` is translation of old messages for somebody scrolling back. */
const PER_ORG: Record<AiFeature | 'history', { max: number; seconds: number }> = {
  history: { max: 60, seconds: 60 }, translate: { max: 120, seconds: 60 }, assist: { max: 20, seconds: 60 }, listing: { max: 10, seconds: 60 }, search: { max: 20, seconds: 60 }, image: { max: 20, seconds: 3600 }, watch: { max: 40, seconds: 60 },
};

/**
 * The only door to the AI vendor. Every call is limited per company, counted before it runs against the
 * daily budget and the company's share of it, and written to the usage table after. New messages keep
 * being translated when everything else has used up its part.
 */
@Injectable()
export class AiService {
  private readonly log = new Logger('AI');
  constructor(@Inject(AI_PROVIDER) private readonly provider: AiProvider | null, @Inject(ENV) private readonly env: Env, private readonly redis: RedisService, private readonly prisma: PrismaService) {}

  get available() { return this.provider !== null; }

  structured<T>(req: { feature: AiFeature; name: string; schema: z.ZodType<T>; system: string; user: string; actor: AiActor; strong?: boolean; /** Let the cheap model think first. Strong ones always do. */ think?: boolean; /** Can wait: old messages somebody scrolled back to. */ background?: boolean; maxOutputTokens?: number; timeoutMs?: number }): Promise<T> {
    const model = req.strong ? this.env.AI_ASSIST_MODEL : this.env.AI_TRANSLATE_MODEL;
    return this.run(req, model, req.strong ? RESERVE_MICROS.strong : req.feature === 'watch' ? RESERVE_MICROS.reading : RESERVE_MICROS.quick, async (p, safetyId) => {
      const r = await p.structured({
        model, effort: req.strong || req.think ? 'low' : 'none', name: req.name, schema: req.schema, system: req.system, user: req.user,
        maxOutputTokens: req.maxOutputTokens ?? 8000, timeoutMs: req.timeoutMs ?? (req.strong ? 60_000 : 20_000), safetyId,
      });
      return { value: r.data, usage: r.usage, images: 0 };
    });
  }

  image(req: { prompt: string; references: { data: Buffer; mime: string }[]; actor: AiActor }): Promise<{ data: Buffer; mime: string }> {
    const model = this.env.AI_IMAGE_MODEL;
    return this.run({ feature: 'image', actor: req.actor }, model, RESERVE_MICROS.image, async (p, safetyId) => {
      const r = await p.image({ model, quality: this.env.AI_IMAGE_QUALITY, prompt: req.prompt, references: req.references, safetyId });
      return { value: { data: r.data, mime: r.mime }, usage: r.usage, images: 1 };
    });
  }

  /** Whether a picture could be paid for right now, on top of `pending` others that may not have reserved their money yet. Only a look: the real check is made when it is drawn. */
  async hasRoomForPicture(actor: AiActor, pending = 0): Promise<boolean> {
    if (!this.provider) return false;
    const pots = await this.potsFor(actor, false);
    const spent = await this.redis.client.mget(...pots.map((p) => p.key));
    return pots.every((p, i) => { const used = Number(spent[i] ?? 0); return used + RESERVE_MICROS.image * (1 + pending) <= p.cap || (p.atLeastOne && used <= 0 && !pending); });
  }

  /** Every budget a call counts against. New messages may use all of it when translated; anything else stops before the part kept for them. */
  private async potsFor(actor: AiActor, whole: boolean): Promise<Pot[]> {
    const budget = this.env.AI_DAILY_BUDGET_USD * 1_000_000;
    const usable = whole ? 1 : 1 - this.env.AI_TRANSLATION_RESERVE_PERCENT / 100;
    const org = actor.orgId ? await this.prisma.organization.findUnique({ where: { id: actor.orgId }, select: { createdAt: true } }) : null;
    const isNew = !org || org.createdAt.getTime() > Date.now() - DAY;
    return [
      { key: this.budgetKey(), cap: budget * usable, code: 'AI_BUDGET_REACHED' },
      ...(isNew ? [{ key: this.budgetKey('newcomers'), cap: budget * NEWCOMERS_PART * usable, code: 'AI_BUDGET_REACHED' as const }] : []),
      { key: this.budgetKey('of', subjectOf(actor)), cap: budget * (this.env.AI_COMPANY_SHARE_PERCENT / 100) * usable, code: 'AI_COMPANY_LIMIT', atLeastOne: true },
    ];
  }

  private budgetKey(...part: string[]) { return this.redis.key('ai-spend', new Date().toISOString().slice(0, 10), ...part); }
  async spentTodayMicros() { return Number((await this.redis.client.get(this.budgetKey())) ?? 0); }

  /** Take the amount out of every pot at once, or out of none when one of them does not hold it. */
  private async reserve(pots: Pot[], amount: number) {
    const all = this.redis.client.multi();
    for (const { key } of pots) all.incrby(key, amount).expire(key, 172_800);
    const results = await all.exec();
    // On a small budget one share can be less than a single picture. The first call of the day still goes through.
    const full = pots.find((pot, i) => { const spent = Number(results?.[i * 2]?.[1]); return !(spent <= pot.cap || (pot.atLeastOne && spent === amount)); });
    if (!full) return;
    await this.settle(pots, -amount);
    throw new AppError(full.code, full.code === 'AI_COMPANY_LIMIT' ? 'This company has used its share of the daily AI budget' : 'Daily AI budget reached');
  }
  private async settle(pots: { key: string }[], difference: number) {
    const all = this.redis.client.multi();
    for (const { key } of pots) all.incrby(key, difference);
    await all.exec();
  }

  private async run<T>({ feature, actor, background }: { feature: AiFeature; actor: AiActor; background?: boolean }, model: string, reserve: number, call: (p: AiProvider, safetyId?: string) => Promise<{ value: T; usage: AiUsageCount; images: number }>): Promise<T> {
    if (!this.provider) throw new AppError('AI_UNAVAILABLE', 'No AI key is configured');
    const limit = background ? 'history' : feature;
    await this.redis.limit(`ai-${limit}`, subjectOf(actor), PER_ORG[limit].max, PER_ORG[limit].seconds);

    // Reserve first, settle after: many calls at once cannot slip past the cap together.
    const pots = await this.potsFor(actor, feature === 'translate' && !background);
    await this.reserve(pots, reserve);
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
      await this.settle(pots, cost - reserve).catch(() => undefined);
      await this.prisma.aiUsage
        .create({ data: { feature, model, userId: actor.userId, orgId: actor.orgId, ok, images, latencyMs: Date.now() - started, inputTokens: usage?.inputTokens ?? 0, outputTokens: usage?.outputTokens ?? 0, costMicros: cost } })
        .catch((e: Error) => this.log.warn(e.message));
    }
  }
}
