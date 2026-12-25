import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { detectLocale, LOCALES, type OrderDetail, type OrderStage } from '@zelo/shared';
import type { Job, Queue } from 'bullmq';
import { TranslationService } from '../ai/translation.service.js';
import { AppError } from '../core/errors.js';
import { every } from '../core/every.js';
import { PrismaService } from '../core/prisma.js';
import { asLocale } from '../core/views.js';
import type { Prisma } from '../generated/prisma/client.js';
import { RealtimeService } from '../realtime/realtime.service.js';

export const ORDER_TRANSLATE_QUEUE = 'translate-order-note';
/** An order passes each stage once, so the two together name the event. */
export interface OrderTranslateJob { orderId: string; stage: OrderStage }
type NoteTranslations = OrderDetail['events'][number]['noteTranslations'];

/** A person's words as an event stores them, with what the translation needs to know. */
export const written = (note: string, orgId: string) => ({ note, noteLocale: detectLocale(note), noteOrgId: orgId });

/** Puts progress notes and cancel reasons into the other side's language after they are saved. The original is never touched. */
@Injectable()
export class OrderTranslator implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger('OrderTranslate');
  private stop = () => {};
  constructor(
    @InjectQueue(ORDER_TRANSLATE_QUEUE) private readonly queue: Queue<OrderTranslateJob>, private readonly prisma: PrismaService, private readonly translation: TranslationService,
    private readonly realtime: RealtimeService,
  ) {}

  /** Never waits and never throws: the order is already saved, with or without a translation. */
  enqueue({ orderId, stage }: OrderTranslateJob, jobId?: string) {
    if (!this.translation.available) return;
    void this.queue
      .add('translate', { orderId, stage }, { jobId, attempts: 4, backoff: { type: 'exponential', delay: 2000 }, removeOnComplete: true, removeOnFail: true })
      .catch((e: Error) => this.log.error(`queue unavailable: ${e.message}`));
  }

  /** After a start, whatever the last day left. While running, twice for each note: enough for a lost job, and one that cannot be translated is not tried for ever. */
  async onApplicationBootstrap() {
    await this.sweep(86_400_000, 0);
    this.stop();
    this.stop = every(300_000, () => this.sweep(720_000, 120_000));
  }
  onModuleDestroy() { this.stop(); }

  /** Picks up what a crash, a restart or a day without AI left untranslated, by age in milliseconds. */
  async sweep(oldest: number, youngest: number) {
    const missed = await this.prisma.orderEvent.findMany({
      where: { createdAt: { gt: new Date(Date.now() - oldest), lte: new Date(Date.now() - youngest) }, note: { not: null }, noteLocale: { not: null }, noteTranslations: { equals: {} } },
      select: { orderId: true, stage: true }, orderBy: { createdAt: 'desc' }, take: 200,
    }).catch(() => []);
    for (const e of missed) this.enqueue(e, `sweep-${e.orderId}-${e.stage}`);
  }

  async run({ orderId, stage }: OrderTranslateJob) {
    const e = await this.prisma.orderEvent.findUnique({ where: { orderId_stage: { orderId, stage } }, include: { order: { select: { buyerOrgId: true, supplierOrgId: true } } } });
    const from = asLocale(e?.noteLocale ?? null);
    if (!e?.note || !from) return;
    const translations = { ...(e.noteTranslations as NoteTranslations) };
    const readers = await this.prisma.user.findMany({ where: { memberships: { some: { orgId: { in: [e.order.buyerOrgId, e.order.supplierOrgId] } } } }, select: { locale: true }, distinct: ['locale'] });
    for (const to of LOCALES.filter((l) => l !== from && !translations[l] && readers.some((r) => r.locale === l))) {
      // Counted against the company that wrote it, also when this runs after a restart.
      const r = await this.translation.translate({ text: e.note, from, to, kind: 'note', actor: { userId: e.actorId, orgId: e.noteOrgId } });
      translations[to] = { text: r.text, issues: r.issues };
      await this.prisma.orderEvent.update({ where: { id: e.id }, data: { noteTranslations: translations as unknown as Prisma.InputJsonObject } });
      this.realtime.toConversation(e.order, 'order:changed', { orderId });
    }
  }
}

@Processor(ORDER_TRANSLATE_QUEUE, { concurrency: 4 })
export class OrderTranslateWorker extends WorkerHost {
  constructor(private readonly translator: OrderTranslator) { super(); }
  async process(job: Job<OrderTranslateJob>) {
    try { await this.translator.run(job.data); } catch (e) {
      // Retrying cannot fix a missing key, a spent budget or a refusal.
      if (!(e instanceof AppError && ['AI_UNAVAILABLE', 'AI_BUDGET_REACHED', 'AI_COMPANY_LIMIT', 'AI_REFUSED'].includes(e.code))) throw e;
    }
  }
}
