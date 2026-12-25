import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { LOCALES, type ErrorCode, type Locale, type SpecFields } from '@zelo/shared';
import type { Job, Queue } from 'bullmq';
import { AiService } from '../ai/ai.service.js';
import { TranslationService } from '../ai/translation.service.js';
import { ChatService } from '../chat/chat.service.js';
import { AppError } from '../core/errors.js';
import { secretToken } from '../core/ids.js';
import { PrismaService } from '../core/prisma.js';
import { RedisService } from '../core/redis.js';
import { asLocale, text } from '../core/views.js';
import { FilesService } from '../files/files.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationService } from '../notifications/notifications.js';
import { designPrompt } from './design-prompt.js';

export const DESIGN_QUEUE = 'design-version';
/** runId belongs to one press of the button. actor is who pressed it: their company pays from its limit. */
export interface DesignJob { versionId: string; runId: string; actor: { userId: string; orgId: string } }
const STUCK_SECONDS = 600;

const versionInclude = {
  design: { include: { conversation: { include: { product: { include: { translations: true, category: true } }, specs: { orderBy: { version: 'desc' }, take: 1 } } }, versions: { select: { id: true } } } },
} as const satisfies Prisma.DesignVersionInclude;
type VersionRow = Prisma.DesignVersionGetPayload<{ include: typeof versionInclude }>;

/** Draws pictures and translates instructions after the request has already been answered. */
@Injectable()
export class DesignGenerator implements OnApplicationBootstrap {
  private readonly log = new Logger('Designs');
  constructor(
    @InjectQueue(DESIGN_QUEUE) private readonly queue: Queue<DesignJob>, private readonly prisma: PrismaService, private readonly redis: RedisService, private readonly ai: AiService,
    private readonly translation: TranslationService, private readonly files: FilesService, private readonly chat: ChatService, private readonly notifications: NotificationService,
  ) {}

  private runKey(versionId: string) { return this.redis.key('design-run', versionId); }

  /** Call only after winning the switch to GENERATING. */
  async enqueuePicture(versionId: string, actor: DesignJob['actor']) {
    const runId = secretToken();
    try {
      await this.redis.client.set(this.runKey(versionId), runId, 'EX', STUCK_SECONDS);
      await this.queue.add('picture', { versionId, runId, actor }, { attempts: 1, removeOnComplete: true, removeOnFail: true });
    } catch (e) {
      this.log.error(`queue unavailable: ${(e as Error).message}`);
      await this.fail(versionId, 'AI_FAILED', runId);
    }
  }
  /** A missing translation is only a missing convenience, so a queue problem is logged and nothing more. */
  async enqueueTranslation(versionId: string, actor: DesignJob['actor']) {
    if (!this.translation.available) return;
    await this.queue
      .add('translate', { versionId, runId: '', actor }, { attempts: 3, backoff: { type: 'exponential', delay: 1500 }, removeOnComplete: true, removeOnFail: true })
      .catch((e: Error) => this.log.warn(e.message));
  }

  /**
   * One run per press of the button. A delivery that comes twice, or an old job that wakes up after
   * a retry replaced it, does not hold the current run id and stops here, before any money is spent.
   */
  private async claim(versionId: string, runId: string): Promise<'mine' | 'taken' | 'expired'> {
    const swap = `local v = redis.call('GET', KEYS[1])
      if not v then return 'expired' end
      if v ~= ARGV[1] then return 'taken' end
      redis.call('SET', KEYS[1], 'running:' .. ARGV[1], 'KEEPTTL')
      return 'mine'`;
    return (await this.redis.client.eval(swap, 1, this.runKey(versionId), runId)) as 'mine' | 'taken' | 'expired';
  }

  /** Let go of a version. False means a newer run owns it now, so this one must not touch the result. */
  private async release(versionId: string, runId: string): Promise<boolean> {
    const drop = `local v = redis.call('GET', KEYS[1])
      if v and v ~= ARGV[1] and v ~= 'running:' .. ARGV[1] then return 0 end
      redis.call('DEL', KEYS[1])
      return 1`;
    return (await this.redis.client.eval(drop, 1, this.runKey(versionId), runId)) === 1;
  }

  async draw({ versionId, runId, actor }: DesignJob) {
    const claimed = await this.claim(versionId, runId);
    if (claimed === 'taken') return;
    if (claimed === 'expired') return this.fail(versionId, 'AI_FAILED', runId);
    const v = await this.prisma.designVersion.findUnique({ where: { id: versionId }, include: versionInclude });
    if (!v || v.status !== 'GENERATING') return;
    const { conversation } = v.design;
    const spec = (conversation.specs[0]?.fields as SpecFields | undefined) ?? null;
    const references = await this.pictures(v);
    const title = conversation.product?.translations.find((t) => t.locale === 'en') ?? conversation.product?.translations[0];
    const image = await this.ai.image({
      actor, references,
      prompt: designPrompt({
        instructions: v.instructions, spec, productType: spec?.product ?? title?.title ?? text(conversation.product?.category.names).en ?? null,
        isRevision: v.baseVersionId !== null, references: references.length - (v.baseVersionId ? 1 : 0),
      }),
    });
    if (!(await this.release(v.id, runId))) return;
    const file = await this.files.save({ data: image.data, name: `${v.design.title.slice(0, 120)} v${v.version}.webp`, purpose: 'DESIGN', isAi: true, uploaderId: actor.userId, orgId: actor.orgId, conversationId: conversation.id });
    const saved = await this.prisma.designVersion.updateMany({ where: { id: v.id, status: 'GENERATING' }, data: { status: 'READY', fileId: file.id, error: null } });
    if (!saved.count) return;
    await this.refresh(v);
    // Its card in the chat already counts as something new, and nobody is waiting for this one.
    if (v.automatic) return;
    const href = `/messages/${conversation.id}`;
    await Promise.all([conversation.buyerOrgId, conversation.supplierOrgId].map((orgId) => this.notifications.toOrg(orgId, 'DESIGN_READY', { title: v.design.title, version: v.version }, href)));
  }

  /** The version being changed comes first, then the reference pictures in the order they were chosen. */
  private async pictures(v: VersionRow) {
    const base = v.baseVersionId ? await this.prisma.designVersion.findUnique({ where: { id: v.baseVersionId }, select: { fileId: true } }) : null;
    const ids = [...(base?.fileId ? [base.fileId] : []), ...v.referenceFileIds];
    const rows = await this.prisma.fileAsset.findMany({ where: { id: { in: ids }, conversationId: v.design.conversationId } });
    const ordered = ids.map((id) => rows.find((r) => r.id === id));
    // Drawing without a picture the person asked for would give them something else than they paid for.
    if ((v.baseVersionId && !base?.fileId) || ordered.some((r) => !r)) throw new AppError('AI_FAILED', 'A picture this version needs is gone');
    return Promise.all(ordered.map(async (r) => ({ data: await this.files.read(r!), mime: r!.mime })));
  }

  async fail(versionId: string, code: ErrorCode, runId: string) {
    // Before the status changes: afterwards a retry may already have written its own run id.
    if (!(await this.release(versionId, runId).catch(() => true))) return;
    const failed = await this.prisma.designVersion.updateMany({ where: { id: versionId, status: 'GENERATING' }, data: { status: 'FAILED', error: code } });
    if (!failed.count) return;
    const v = await this.prisma.designVersion.findUnique({ where: { id: versionId }, include: versionInclude });
    if (v) await this.refresh(v);
  }

  /** Every card of a design shows all its versions, so all of them are refreshed. */
  private refresh(v: VersionRow) { return this.chat.changed(v.design.conversationId, v.design.versions.map((x) => x.id)); }

  async translate({ versionId, actor }: DesignJob) {
    const v = await this.prisma.designVersion.findUnique({ where: { id: versionId }, include: versionInclude });
    const from = asLocale(v?.locale ?? null);
    if (!v || !from || !v.instructions) return;
    const { buyerOrgId, supplierOrgId } = v.design.conversation;
    const readers = await this.prisma.user.findMany({ where: { memberships: { some: { orgId: { in: [buyerOrgId, supplierOrgId] } } } }, select: { locale: true }, distinct: ['locale'] });
    // A job can be delivered twice; what is already translated is not paid for again.
    const before = text(v.instructionTranslations);
    const translations: Partial<Record<Locale, string>> = {};
    for (const to of LOCALES.filter((l) => l !== from && !before[l] && readers.some((r) => r.locale === l))) {
      const result = await this.translation.translate({ text: v.instructions, from, to, actor, kind: 'note' });
      // There is no place here to show a figure warning, so a doubtful translation is left out and people read the original.
      if (result.ok) translations[to] = result.text;
    }
    if (!Object.keys(translations).length) return;
    await this.prisma.designVersion.update({ where: { id: v.id }, data: { instructionTranslations: { ...before, ...translations } } });
    await this.refresh(v);
  }

  /** Versions whose run was lost in a crash. The run key outlives a restart, so a retry of an old version is left alone. */
  async onApplicationBootstrap() {
    const old = await this.prisma.designVersion.findMany({ where: { status: 'GENERATING', createdAt: { lt: new Date(Date.now() - STUCK_SECONDS * 1000) } }, select: { id: true }, take: 500 }).catch(() => []);
    for (const { id } of old) {
      const active = await this.redis.client.exists(this.runKey(id)).catch(() => 1);
      if (!active) await this.fail(id, 'AI_FAILED', '').catch((e: Error) => this.log.warn(e.message));
    }
  }
}

const REASONS: ErrorCode[] = ['AI_UNAVAILABLE', 'AI_BUDGET_REACHED', 'AI_COMPANY_LIMIT', 'AI_REFUSED', 'RATE_LIMITED'];

/** A stalled picture is failed, not run again: the person decides whether to pay for another try. */
@Processor(DESIGN_QUEUE, { concurrency: 4, maxStalledCount: 0 })
export class DesignWorker extends WorkerHost {
  private readonly log = new Logger('Designs');
  constructor(private readonly generator: DesignGenerator) { super(); }
  async process(job: Job<DesignJob>) {
    if (job.name === 'translate') return this.generator.translate(job.data);
    try {
      await this.generator.draw(job.data);
    } catch (e) {
      this.log.warn(`picture ${job.data.versionId}: ${(e as Error).message}`);
      await this.generator.fail(job.data.versionId, e instanceof AppError && REASONS.includes(e.code) ? e.code : 'AI_FAILED', job.data.runId);
    }
  }
  @OnWorkerEvent('failed')
  async onFailed(job: Job<DesignJob> | undefined) {
    if (job?.name === 'picture') await this.generator.fail(job.data.versionId, 'AI_FAILED', job.data.runId).catch((e: Error) => this.log.warn(e.message));
  }
}
