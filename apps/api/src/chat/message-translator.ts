import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { LOCALES, type Locale } from '@zelo/shared';
import type { Job, Queue } from 'bullmq';
import { TranslationService } from '../ai/translation.service.js';
import { AppError } from '../core/errors.js';
import { PrismaService } from '../core/prisma.js';
import { Prisma } from '../generated/prisma/client.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { translationView } from './message-views.js';

export const TRANSLATE_QUEUE = 'translate-message';
interface TranslateJob { translationId: string }
const ATTEMPTS = 3;
const CONTEXT_MESSAGES = 6;

/** Translation runs beside delivery, never in front of it: a message is already on both screens when this starts. */
@Injectable()
export class MessageTranslator implements OnApplicationBootstrap {
  private readonly log = new Logger('Translate');
  constructor(@InjectQueue(TRANSLATE_QUEUE) private readonly queue: Queue<TranslateJob>, private readonly prisma: PrismaService, private readonly translation: TranslationService, private readonly realtime: RealtimeService) {}

  /** Languages other people in this conversation read. */
  async targetsFor(c: { buyerOrgId: string; supplierOrgId: string }, source: Locale | null): Promise<Locale[]> {
    if (!source) return [];
    const readers = await this.prisma.user.findMany({ where: { memberships: { some: { orgId: { in: [c.buyerOrgId, c.supplierOrgId] } } } }, select: { locale: true }, distinct: ['locale'] });
    return LOCALES.filter((l) => l !== source && readers.some((r) => r.locale === l));
  }

  /** Rows to create with the message itself, so a crash right after saving still leaves a visible pending translation. */
  initialRows(targets: Locale[]): Prisma.MessageTranslationCreateManyMessageInput[] {
    return targets.map((locale) => ({ locale, status: this.translation.available ? ('PENDING' as const) : ('UNAVAILABLE' as const) }));
  }

  async enqueue(translationIds: string[]) {
    if (!translationIds.length) return;
    try {
      await this.queue.addBulk(translationIds.map((translationId) => ({ name: 'translate', data: { translationId }, opts: { attempts: ATTEMPTS, backoff: { type: 'exponential', delay: 1500 }, removeOnComplete: true, removeOnFail: true } })));
    } catch (e) {
      this.log.error(`queue unavailable: ${(e as Error).message}`);
      await Promise.all(translationIds.map((id) => this.fail(id, 'FAILED')));
    }
  }

  /** Ask for a language that is missing, or try again after a failure. */
  async request(messageId: string, locale: Locale) {
    const row = await this.prisma.messageTranslation.upsert({ where: { messageId_locale: { messageId, locale } }, create: { messageId, locale, status: this.translation.available ? 'PENDING' : 'UNAVAILABLE' }, update: {} });
    if (row.status === 'DONE' || !this.translation.available) return row;
    // Only one caller wins the switch to PENDING, so ten clicks queue one job.
    const claimed = await this.prisma.messageTranslation.updateMany({ where: { id: row.id, status: { in: ['FAILED', 'UNAVAILABLE', 'NEEDS_REVIEW'] }, correctedText: null }, data: { status: 'PENDING' } });
    const isNew = Date.now() - row.createdAt.getTime() < 2000 && row.status === 'PENDING' && row.attempts === 0;
    if (claimed.count || isNew) await this.enqueue([row.id]);
    return this.prisma.messageTranslation.findUniqueOrThrow({ where: { id: row.id } });
  }

  /** Fill in what a reader is missing on a page they just opened, e.g. after changing their language. */
  async backfill(rows: { id: string; text: string | null; locale: string | null; translations: { locale: string; status: string }[] }[], reader: Locale) {
    if (!this.translation.available) return;
    const missing = rows.filter((r) => r.text && r.locale && r.locale !== reader && !r.translations.some((t) => t.locale === reader && t.status !== 'UNAVAILABLE'));
    if (!missing.length) return;
    await this.prisma.messageTranslation.createMany({ data: missing.map((r) => ({ messageId: r.id, locale: reader, status: 'UNAVAILABLE' as const })), skipDuplicates: true });
    const found = await this.prisma.messageTranslation.findMany({ where: { messageId: { in: missing.map((r) => r.id) }, locale: reader, status: 'UNAVAILABLE' }, select: { id: true } });
    const claimed: string[] = [];
    for (const { id } of found) {
      const r = await this.prisma.messageTranslation.updateMany({ where: { id, status: 'UNAVAILABLE' }, data: { status: 'PENDING' } });
      if (r.count) claimed.push(id);
    }
    await this.enqueue(claimed);
  }

  async run(translationId: string) {
    const t = await this.prisma.messageTranslation.findUnique({ where: { id: translationId }, include: { message: { include: { conversation: true } } } });
    if (!t || t.status !== 'PENDING' || !t.message.text || !t.message.locale) return;
    const { message } = t;
    const earlier = await this.prisma.message.findMany({ where: { conversationId: message.conversationId, seq: { lt: message.seq }, text: { not: null } }, orderBy: { seq: 'desc' }, take: CONTEXT_MESSAGES, select: { text: true, senderOrgId: true } });
    const result = await this.translation.translate({
      text: message.text!, from: message.locale as Locale, to: t.locale as Locale, actor: { userId: message.senderId, orgId: message.senderOrgId },
      context: earlier.reverse().map((m) => ({ speaker: m.senderOrgId === message.conversation.buyerOrgId ? 'Buyer' : 'Supplier', text: m.text!.slice(0, 600) })),
    });
    // Only while still waiting: a person may have corrected it in the meantime, and their words win.
    const saved = await this.prisma.messageTranslation.updateMany({
      where: { id: t.id, status: 'PENDING', correctedText: null },
      data: { status: result.ok ? 'DONE' : 'NEEDS_REVIEW', text: result.text, figureIssues: result.issues ? JSON.parse(JSON.stringify(result.issues)) : Prisma.DbNull, attempts: { increment: result.attempts } },
    });
    if (saved.count) this.publish(message.conversation, message.id, await this.prisma.messageTranslation.findUniqueOrThrow({ where: { id: t.id } }));
    // Keep the machine's version for reference beside the correction.
    else await this.prisma.messageTranslation.updateMany({ where: { id: t.id, text: null }, data: { text: result.text } });
  }

  async fail(translationId: string, status: 'FAILED' | 'UNAVAILABLE') {
    const { count } = await this.prisma.messageTranslation.updateMany({ where: { id: translationId, status: 'PENDING', correctedText: null }, data: { status } });
    const row = count ? await this.prisma.messageTranslation.findUnique({ where: { id: translationId }, include: { message: { select: { id: true, conversation: true } } } }) : null;
    if (row) this.publish(row.message.conversation, row.message.id, row);
  }

  private publish(c: { id: string; buyerOrgId: string; supplierOrgId: string }, messageId: string, row: Prisma.MessageTranslationGetPayload<object>) {
    this.realtime.toConversation(c, 'translation:update', { conversationId: c.id, messageId, translation: translationView(row) });
  }

  /** Pick up anything left pending by a crash or restart. */
  async onApplicationBootstrap() {
    const stuck = await this.prisma.messageTranslation.findMany({ where: { status: 'PENDING', updatedAt: { lt: new Date(Date.now() - 120_000) } }, select: { id: true }, take: 500 }).catch(() => []);
    await this.enqueue(stuck.map((s) => s.id));
  }
}

@Processor(TRANSLATE_QUEUE, { concurrency: 8 })
export class TranslateWorker extends WorkerHost {
  constructor(private readonly translator: MessageTranslator) { super(); }
  async process(job: Job<TranslateJob>) {
    try {
      await this.translator.run(job.data.translationId);
    } catch (e) {
      // Retrying cannot fix a missing key, a spent budget or a refusal.
      if (e instanceof AppError && (e.code === 'AI_UNAVAILABLE' || e.code === 'AI_BUDGET_REACHED')) return this.translator.fail(job.data.translationId, 'UNAVAILABLE');
      if (e instanceof AppError && e.code === 'AI_REFUSED') return this.translator.fail(job.data.translationId, 'FAILED');
      throw e;
    }
  }
  @OnWorkerEvent('failed')
  async onFailed(job: Job<TranslateJob> | undefined) {
    if (job && job.attemptsMade >= (job.opts.attempts ?? 1)) await this.translator.fail(job.data.translationId, 'FAILED');
  }
}
