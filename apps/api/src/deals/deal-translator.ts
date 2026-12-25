import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { detectLocale, isLocale, SPEC_TEXT_FIELDS, type Locale, type SpecFields, type SpecView } from '@zelo/shared';
import type { Job, Queue } from 'bullmq';
import type { AiActor } from '../ai/ai.service.js';
import { TranslationService } from '../ai/translation.service.js';
import { ChatService } from '../chat/chat.service.js';
import { AppError } from '../core/errors.js';
import { PrismaService } from '../core/prisma.js';
import { text as localized } from '../core/views.js';

export const DEAL_TRANSLATE_QUEUE = 'translate-deal';
export interface DealTranslateJob { kind: 'spec' | 'quote-note'; ids: string[]; actor: AiActor }
type Sides = { buyerOrgId: string; supplierOrgId: string };

/** One job's translations. The same words sent to ten suppliers are translated once. */
class Batch {
  private readonly seen = new Map<string, Promise<string | null>>();
  /** Something failed that may work on another try. */
  retry = false;
  constructor(private readonly translation: TranslationService, private readonly actor: AiActor) {}

  get(text: string, from: Locale, to: Locale): Promise<string | null> {
    const key = `${to}|${text}`;
    let result = this.seen.get(key);
    if (!result) this.seen.set(key, (result = this.translate(text, from, to)));
    return result;
  }
  private async translate(text: string, from: Locale, to: Locale) {
    try {
      const r = await this.translation.translate({ text, from, to, kind: 'note', actor: this.actor });
      // These records have no place to flag a wrong figure, so the reader keeps the original instead.
      return r.ok ? r.text : null;
    } catch (e) {
      // Retrying cannot fix a missing key, a spent budget or a refusal.
      if (!(e instanceof AppError && ['AI_UNAVAILABLE', 'AI_BUDGET_REACHED', 'AI_REFUSED'].includes(e.code))) this.retry = true;
      return null;
    }
  }
}

/** Fills in the other languages of spec fields and quote notes after they are saved. */
@Injectable()
export class DealTranslator implements OnApplicationBootstrap {
  private readonly log = new Logger('DealTranslate');
  constructor(@InjectQueue(DEAL_TRANSLATE_QUEUE) private readonly queue: Queue<DealTranslateJob>, private readonly prisma: PrismaService, private readonly translation: TranslationService, private readonly chat: ChatService) {}

  /** Never waits and never throws: the deal is already saved, with or without a translation. */
  enqueue(job: DealTranslateJob) {
    if (!job.ids.length || !this.translation.available) return;
    void this.queue
      .add('translate', job, { attempts: 4, backoff: { type: 'exponential', delay: 2000 }, removeOnComplete: true, removeOnFail: true })
      .catch((e: Error) => this.log.error(`queue unavailable: ${e.message}`));
  }

  /**
   * Picks up what a crash or restart left untranslated in the last day. What is already there is skipped,
   * so doing this again costs nothing for finished records.
   */
  async onApplicationBootstrap() {
    const recent = { createdAt: { gt: new Date(Date.now() - 86_400_000) } };
    const [specs, notes] = await Promise.all([
      this.prisma.specRevision.findMany({ where: { ...recent, translations: { equals: {} } }, select: { id: true, createdById: true, conversation: { select: { buyerOrgId: true, supplierOrgId: true } } }, orderBy: { createdAt: 'desc' }, take: 200 }),
      this.prisma.quoteRevision.findMany({ where: { ...recent, note: { not: null }, noteTranslations: { equals: {} } }, select: { id: true, createdById: true, proposedByOrgId: true }, orderBy: { createdAt: 'desc' }, take: 200 }),
    ]).catch(() => [[], []]);
    // Counted against the company that wrote it, as it would have been without the restart.
    const members = await this.prisma.membership.findMany({ where: { userId: { in: specs.map((x) => x.createdById) } }, select: { userId: true, orgId: true } }).catch(() => []);
    for (const x of specs) {
      const orgId = [x.conversation.buyerOrgId, x.conversation.supplierOrgId].find((org) => members.some((m) => m.userId === x.createdById && m.orgId === org));
      // Whoever wrote it has left both companies: their readers can still see the original.
      if (orgId) this.enqueue({ kind: 'spec', ids: [x.id], actor: { userId: x.createdById, orgId } });
    }
    for (const x of notes) this.enqueue({ kind: 'quote-note', ids: [x.id], actor: { userId: x.createdById, orgId: x.proposedByOrgId } });
  }

  /** Languages people in any of these companies read. */
  async readers(orgIds: string[]): Promise<Locale[]> {
    const rows = await this.prisma.user.findMany({ where: { memberships: { some: { orgId: { in: orgIds } } } }, select: { locale: true }, distinct: ['locale'] });
    return rows.map((r) => r.locale).filter(isLocale);
  }

  async run(job: DealTranslateJob) {
    const batch = new Batch(this.translation, job.actor);
    await (job.kind === 'spec' ? this.specs(job.ids, batch) : this.notes(job.ids, batch));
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
          if (!translated) return;
          translations[to] = { ...translations[to], [field]: translated };
          added = true;
        });
      }));
      if (!added) return;
      await this.prisma.specRevision.update({ where: { id: row.id }, data: { translations } });
      // Version 1 may have come with a request, whose card shows the same fields.
      await this.chat.changed(row.conversationId, [row.id, ...(row.version === 1 && row.conversation.rfqId ? [row.conversation.rfqId] : [])]);
    }));
  }

  private async notes(ids: string[], batch: Batch) {
    const rows = await this.prisma.quoteRevision.findMany({ where: { id: { in: ids } }, include: { quote: { include: { conversation: { select: { buyerOrgId: true, supplierOrgId: true } } } } } });
    for (const row of rows) {
      if (!row.note || !isLocale(row.noteLocale)) continue;
      const from = row.noteLocale;
      const translations = localized(row.noteTranslations);
      let added = false;
      for (const to of await this.sideReaders(row.quote.conversation)) {
        if (to === from || translations[to]) continue;
        const translated = await batch.get(row.note, from, to);
        if (!translated) continue;
        translations[to] = translated;
        added = true;
      }
      if (!added) continue;
      await this.prisma.quoteRevision.update({ where: { id: row.id }, data: { noteTranslations: translations } });
      await this.chat.changed(row.quote.conversationId, [row.quoteId]);
    }
  }

  private sideReaders(c: Sides) { return this.readers([c.buyerOrgId, c.supplierOrgId]); }
}

@Processor(DEAL_TRANSLATE_QUEUE, { concurrency: 4 })
export class DealTranslateWorker extends WorkerHost {
  constructor(private readonly translator: DealTranslator) { super(); }
  process(job: Job<DealTranslateJob>) { return this.translator.run(job.data); }
}
