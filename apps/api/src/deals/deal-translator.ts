import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { cityName, detectLocale, foreignTo, isLocale, SPEC_TEXT_FIELDS, translationOf, type Locale, type NoteTranslation, type QuoteBody, type SpecFields, type SpecView, type WordTranslations } from '@zelo/shared';
import type { Job, Queue } from 'bullmq';
import type { AiActor } from '../ai/ai.service.js';
import { TranslationService } from '../ai/translation.service.js';
import { ChatService } from '../chat/chat.service.js';
import { AppError } from '../core/errors.js';
import { every } from '../core/every.js';
import { PrismaService } from '../core/prisma.js';
import type { Prisma } from '../generated/prisma/client.js';
import { RealtimeService } from '../realtime/realtime.service.js';

export const DEAL_TRANSLATE_QUEUE = 'translate-deal';
export interface DealTranslateJob { kind: 'spec' | 'quote'; ids: string[]; actor: AiActor }
type Sides = { buyerOrgId: string; supplierOrgId: string };

/** Everything a person wrote on an offer: the note, what each line is, names of fees, and the place. */
export const wordsOn = (r: { note?: string | null; items: unknown; fees: unknown; incotermPlace?: string | null }): string[] =>
  [...new Set([r.note, ...(r.items as QuoteBody['items']).map((i) => i.description), ...(r.fees as QuoteBody['fees']).map((f) => f.label), r.incotermPlace].filter((x) => !!x))] as string[];

/** One job's translations. The same words sent to ten suppliers are translated once. */
class Batch {
  private readonly seen = new Map<string, Promise<(NoteTranslation & { ok: boolean }) | null>>();
  /** Something failed that may work on another try. */
  retry = false;
  constructor(private readonly translation: TranslationService, private readonly actor: AiActor) {}

  get(text: string, from: Locale, to: Locale) {
    const key = `${to}|${text}`;
    let result = this.seen.get(key);
    if (!result) this.seen.set(key, (result = this.translate(text, from, to)));
    return result;
  }
  private async translate(text: string, from: Locale, to: Locale) {
    try {
      const { text: translated, issues, ok } = await this.translation.translate({ text, from, to, kind: 'note', actor: this.actor });
      return { text: translated, issues, ok };
    } catch (e) {
      // Retrying cannot fix a missing key, a spent budget or a refusal.
      if (!(e instanceof AppError && ['AI_UNAVAILABLE', 'AI_BUDGET_REACHED', 'AI_COMPANY_LIMIT', 'AI_REFUSED'].includes(e.code))) this.retry = true;
      return null;
    }
  }
}

/** Fills in the other languages of spec fields and of the words on offers after they are saved. */
@Injectable()
export class DealTranslator implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly log = new Logger('DealTranslate');
  private stop = () => {};
  constructor(@InjectQueue(DEAL_TRANSLATE_QUEUE) private readonly queue: Queue<DealTranslateJob>, private readonly prisma: PrismaService, private readonly translation: TranslationService, private readonly chat: ChatService, private readonly realtime: RealtimeService) {}

  /** Never waits and never throws: the deal is already saved, with or without a translation. */
  enqueue(job: DealTranslateJob, jobId?: string) {
    if (!job.ids.length || !this.translation.available) return;
    void this.queue
      .add('translate', job, { jobId, attempts: 4, backoff: { type: 'exponential', delay: 2000 }, removeOnComplete: true, removeOnFail: true })
      .catch((e: Error) => this.log.error(`queue unavailable: ${e.message}`));
  }

  /** After a start, whatever the last day left. While running, twice for each record: enough for a lost job, and one that cannot be translated is not paid for again and again. */
  async onApplicationBootstrap() {
    await this.sweep(86_400_000, 0);
    this.stop();
    this.stop = every(300_000, () => this.sweep(720_000, 120_000));
  }
  onModuleDestroy() { this.stop(); }

  /**
   * Picks up what a crash or restart left untranslated, by age in milliseconds. What is already there is skipped,
   * so doing this again costs nothing for finished records.
   */
  async sweep(oldest: number, youngest: number) {
    const recent = { createdAt: { gt: new Date(Date.now() - oldest), lte: new Date(Date.now() - youngest) } };
    const [specs, offers] = await Promise.all([
      this.prisma.specRevision.findMany({ where: { ...recent, translations: { equals: {} } }, select: { id: true, createdById: true, conversation: { select: { buyerOrgId: true, supplierOrgId: true } } }, orderBy: { createdAt: 'desc' }, take: 200 }),
      // A counteroffer starts with the translations of words that did not change, so having some says nothing about the rest.
      this.prisma.quoteRevision.findMany({ where: recent, select: { id: true, createdById: true, proposedByOrgId: true }, orderBy: { createdAt: 'desc' }, take: 200 }),
    ]).catch(() => [[], []]);
    // Counted against the company that wrote it, as it would have been without the restart.
    const members = await this.prisma.membership.findMany({ where: { userId: { in: specs.map((x) => x.createdById) } }, select: { userId: true, orgId: true } }).catch(() => []);
    for (const x of specs) {
      const orgId = [x.conversation.buyerOrgId, x.conversation.supplierOrgId].find((org) => members.some((m) => m.userId === x.createdById && m.orgId === org));
      // Whoever wrote it has left both companies: their readers can still see the original.
      if (orgId) this.enqueue({ kind: 'spec', ids: [x.id], actor: { userId: x.createdById, orgId } }, `sweep-${x.id}`);
    }
    for (const x of offers) this.enqueue({ kind: 'quote', ids: [x.id], actor: { userId: x.createdById, orgId: x.proposedByOrgId } }, `sweep-${x.id}`);
  }

  /** Languages people in any of these companies read. */
  async readers(orgIds: string[]): Promise<Locale[]> {
    const rows = await this.prisma.user.findMany({ where: { memberships: { some: { orgId: { in: orgIds } } } }, select: { locale: true }, distinct: ['locale'] });
    return rows.map((r) => r.locale).filter(isLocale);
  }

  async run(job: DealTranslateJob) {
    const batch = new Batch(this.translation, job.actor);
    await (job.kind === 'spec' ? this.specs(job.ids, batch) : this.offers(job.ids, batch));
    if (batch.retry) throw new Error('Some translations failed');
  }

  private async specs(ids: string[], batch: Batch) {
    const rows = await this.prisma.specRevision.findMany({ where: { id: { in: ids } }, include: { conversation: { select: { buyerOrgId: true, supplierOrgId: true, rfqId: true } } } });
    await Promise.all(rows.map(async (row) => {
      const readers = await this.sideReaders(row.conversation);
      const fields = row.fields as SpecFields;
      const translations = { ...(row.translations as SpecView['translations']) };
      let added = false;
      await Promise.all(SPEC_TEXT_FIELDS.flatMap((field) => {
        const value = fields[field];
        // Per field, not per sheet: two sides edit one sheet, each in their own language.
        const from = value ? detectLocale(value) : null;
        if (!value || !from) return [];
        return readers.filter((to) => to !== from && !translations[to]?.[field]).map(async (to) => {
          const translated = await batch.get(value, from, to);
          // A sheet has no place to flag a wrong figure, so the reader keeps the original instead.
          if (!translated?.ok) return;
          translations[to] = { ...translations[to], [field]: translated.text };
          added = true;
        });
      }));
      if (!added) return;
      await this.prisma.specRevision.update({ where: { id: row.id }, data: { translations } });
      // Version 1 may have come with a request, whose card shows the same fields.
      await this.chat.changed(row.conversationId, [row.id, ...(row.version === 1 && row.conversation.rfqId ? [row.conversation.rfqId] : [])]);
    }));
  }

  private async offers(ids: string[], batch: Batch) {
    const rows = await this.prisma.quoteRevision.findMany({ where: { id: { in: ids } }, include: { quote: { include: { order: { select: { id: true } }, conversation: { select: { buyerOrgId: true, supplierOrgId: true } } } } } });
    for (const row of rows) {
      const translations = { ...(row.translations as WordTranslations) };
      let added = false;
      const readers = await this.sideReaders(row.quote.conversation);
      await Promise.all(wordsOn(row).flatMap((words) => readers.map(async (to) => {
        const from = foreignTo(words, to);
        if (!from || translationOf(translations, to, words)) return;
        const known = words === row.incotermPlace ? cityName(words, to) : words;
        const translated = known !== words ? { text: known, issues: null } : await batch.get(words, from, to);
        if (!translated) return;
        // A figure that does not match is kept and shown as a warning: these words are part of what gets agreed.
        translations[to] = { ...translations[to], [words]: { text: translated.text, issues: translated.issues } };
        added = true;
      })));
      if (!added) continue;
      await this.prisma.quoteRevision.update({ where: { id: row.id }, data: { translations: translations as unknown as Prisma.InputJsonObject } });
      await this.chat.changed(row.quote.conversationId, [row.quoteId]);
      if (row.quote.order) this.realtime.toConversation(row.quote.conversation, 'order:changed', { orderId: row.quote.order.id });
    }
  }

  private sideReaders(c: Sides) { return this.readers([c.buyerOrgId, c.supplierOrgId]); }
}

@Processor(DEAL_TRANSLATE_QUEUE, { concurrency: 4 })
export class DealTranslateWorker extends WorkerHost {
  constructor(private readonly translator: DealTranslator) { super(); }
  process(job: Job<DealTranslateJob>) { return this.translator.run(job.data); }
}
