import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { LOCALES, type ErrorCode, type Locale } from '@zelo/shared';
import { DelayedError, UnrecoverableError, type Job, type Queue } from 'bullmq';
import type { AiActor } from '../ai/ai.service.js';
import { TranslationService } from '../ai/translation.service.js';
import { AppError } from '../core/errors.js';
import { every } from '../core/every.js';
import { PrismaService } from '../core/prisma.js';
import { Prisma } from '../generated/prisma/client.js';
import { asLocale } from '../core/views.js';
import { RealtimeService } from '../realtime/realtime.service.js';
import { translationView } from './message-views.js';

export const TRANSLATE_QUEUE = 'translate-message';
/** Who pays, when it is not the writer of the message. `background` is an old message somebody scrolled back to. */
interface Order { actor?: AiActor; background?: boolean }
interface TranslateJob extends Order { translationId: string }
const ATTEMPTS = 3;
/** How long a translation may wait for its company's turn before we say that it did not work. */
const PATIENCE = 3_600_000;
const STUCK_AFTER = 120_000;
const CONTEXT_MESSAGES = 6;

/** What a message is written in. When we could not tell and somebody asks for one language, the words must be in the other. */
export const sourceLocale = (written: string | null, wanted: string): Locale => asLocale(written) ?? LOCALES.find((l) => l !== wanted)!;

/** Translation runs beside delivery, never in front of it: a message is already on both screens when this starts. */
@Injectable()
export class MessageTranslator implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger('Translate');
  private stop = () => {};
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

  /** Asking twice is harmless: the row's id is the job's id, and a job that is still waiting is not added again. */
  async enqueue(translationIds: string[], order: Order = {}) {
    if (!translationIds.length) return;
    try {
      // Jobs without a priority go first, so old messages never hold up new ones.
      await this.queue.addBulk(translationIds.map((translationId) => ({ name: 'translate', data: { translationId, ...order }, opts: { jobId: translationId, priority: order.background ? 10 : undefined, attempts: ATTEMPTS, backoff: { type: 'exponential', delay: 1500 }, removeOnComplete: true, removeOnFail: true } })));
    } catch (e) {
      this.log.error(`queue unavailable: ${(e as Error).message}`);
      await Promise.all(translationIds.map((id) => this.fail(id, 'FAILED')));
    }
  }

  /** Ask for a language that is missing, or try again after a failure. Counted against whoever asks. */
  async request(messageId: string, locale: Locale, actor: AiActor) {
    const row = await this.prisma.messageTranslation.upsert({ where: { messageId_locale: { messageId, locale } }, create: { messageId, locale, status: this.translation.available ? 'PENDING' : 'UNAVAILABLE' }, update: {} });
    if (row.status === 'DONE' || !this.translation.available) return row;
    // Only one caller wins the switch to PENDING, so ten clicks queue one job.
    const claimed = await this.prisma.messageTranslation.updateMany({ where: { id: row.id, status: { in: ['FAILED', 'UNAVAILABLE', 'NEEDS_REVIEW'] }, correctedText: null }, data: { status: 'PENDING' } });
    if (claimed.count || row.status === 'PENDING') await this.enqueue([row.id], { actor });
    return this.prisma.messageTranslation.findUniqueOrThrow({ where: { id: row.id } });
  }

  /** Fill in what a reader is missing on a page they just opened, e.g. after changing their language. The reader's company pays, and it waits behind new messages. */
  async backfill(rows: { id: string; text: string | null; locale: string | null; translations: { locale: string; status: string }[] }[], reader: Locale, actor: AiActor) {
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
    await this.enqueue(claimed, { actor, background: true });
  }

  async run({ translationId, actor, background }: TranslateJob) {
    const t = await this.prisma.messageTranslation.findUnique({ where: { id: translationId }, include: { message: { include: { conversation: true } } } });
    if (!t || t.status !== 'PENDING' || !t.message.text) return;
    const { message } = t;
    const from = sourceLocale(message.locale, t.locale);
    const earlier = await this.prisma.message.findMany({ where: { conversationId: message.conversationId, seq: { lt: message.seq }, text: { not: null } }, orderBy: { seq: 'desc' }, take: CONTEXT_MESSAGES, select: { text: true, senderOrgId: true } });
    const result = await this.translation.translate({
      text: message.text!, from, to: t.locale as Locale, background, actor: actor ?? { userId: message.senderId, orgId: message.senderOrgId },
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

  async onApplicationBootstrap() {
    await this.sweep();
    this.stop();
    this.stop = every(60_000, () => this.sweep());
  }
  onModuleDestroy() { this.stop(); }

  /** Pick up anything left pending without a job, for example by a crash between saving a message and queueing its translation. */
  async sweep() {
    const stuck = await this.prisma.messageTranslation.findMany({
      where: { status: 'PENDING', updatedAt: { lt: new Date(Date.now() - STUCK_AFTER) } }, orderBy: { updatedAt: 'desc' }, take: 500,
      select: { id: true, createdAt: true, message: { select: { createdAt: true, senderOrgId: true, conversation: { select: { buyerOrgId: true, supplierOrgId: true } } } } },
    }).catch(() => []);
    for (const { id, createdAt, message: { conversation: c, ...m } } of stuck) {
      // A row much younger than its message was made for a reader who scrolled back, so it stays theirs.
      const late = createdAt.getTime() - m.createdAt.getTime() > 60_000;
      await this.enqueue([id], late ? { background: true, actor: { orgId: m.senderOrgId === c.buyerOrgId ? c.supplierOrgId : c.buyerOrgId } } : {});
    }
  }
}

/** Trying again cannot fix a missing key, a spent budget or a refusal. */
const FINAL: Partial<Record<ErrorCode, 'FAILED' | 'UNAVAILABLE'>> = { AI_UNAVAILABLE: 'UNAVAILABLE', AI_BUDGET_REACHED: 'UNAVAILABLE', AI_COMPANY_LIMIT: 'UNAVAILABLE', AI_REFUSED: 'FAILED' };

@Processor(TRANSLATE_QUEUE, { concurrency: 8 })
export class TranslateWorker extends WorkerHost {
  constructor(private readonly translator: MessageTranslator) { super(); }
  async process(job: Job<TranslateJob>, token?: string) {
    try {
      await this.translator.run(job.data);
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      // Too many this minute is no failure: wait for the next one. Spread out, so that they do not all come back at once.
      if (e.code === 'RATE_LIMITED' && Date.now() - job.timestamp < PATIENCE) {
        await job.moveToDelayed((Math.floor(Date.now() / 60_000) + 1) * 60_000 + Math.random() * 5000, token);
        throw new DelayedError();
      }
      if (FINAL[e.code]) throw new UnrecoverableError(e.code);
      throw e;
    }
  }
  /** After the job is gone, so that somebody who asks again at once gets a new one. */
  @OnWorkerEvent('failed')
  async onFailed(job: Job<TranslateJob> | undefined, error: Error) {
    if (!job) return;
    if (error instanceof UnrecoverableError) await this.translator.fail(job.data.translationId, FINAL[error.message as ErrorCode] ?? 'FAILED');
    // An old message nobody got round to is tried again the next time somebody opens that page.
    else if (job.attemptsMade >= (job.opts.attempts ?? 1)) await this.translator.fail(job.data.translationId, job.data.background && error instanceof AppError && error.code === 'RATE_LIMITED' ? 'UNAVAILABLE' : 'FAILED');
  }
}
