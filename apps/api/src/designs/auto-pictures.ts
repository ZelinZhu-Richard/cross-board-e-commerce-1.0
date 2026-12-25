import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { DelayedError, type Job, type Queue } from 'bullmq';
import { AiService } from '../ai/ai.service.js';
import { AssistContextService } from '../assist/assist-context.js';
import { keepSentences } from '../assist/assist-words.js';
import { ChatService, type Heard } from '../chat/chat.service.js';
import { ENV, type Env } from '../core/env.js';
import { AppError } from '../core/errors.js';
import { PrismaService } from '../core/prisma.js';
import { asLocale } from '../core/views.js';
import type { Prisma } from '../generated/prisma/client.js';
import { DesignsService } from './designs.service.js';
import { AT_ONCE, pictureAnswer, pictureFacts, pictureSystem, REFERENCES } from './picture-prompt.js';

export const AUTO_PICTURE_QUEUE = 'auto-picture';
/** `by` wrote the message that set it off. Their company, and no other, pays for reading it and for what is drawn. */
export interface LookJob { conversationId: string; seq: number; by: { userId: string; orgId: string }; rfq?: boolean; /** How often the chat was read for this message, each time paid for. */ readings?: number }
/** People write in bursts. Looking only after a pause means one picture for five quick messages, not five. */
const QUIET = 5000;
/** One picture at a time: the next is decided once it is known what the one before was drawn from. */
const NEXT_TRY = 5000;
const PATIENCE = 15 * 60_000;
/** The model hears of this many designs, and in full of the newest few: one it does not hear of would be drawn twice. */
const PICTURES = 30;
const IN_FULL = 5;
const REQUESTS = 12;
/** After this many failures in a row a design is left to the people, who have a button for it. */
const FAILURES = 2;
/** Paid readings for one message. Without a limit the other side could keep this company paying by adding designs. */
const READINGS = 3;
/** What a picture can show of the requirement sheet. */
const VISIBLE = ['product', 'dimensions', 'materials', 'colors', 'logo', 'notes'];

/** What can describe a product and has a look of its own: words, a picture or the details sheet. A request for quotation may not get one, so it does not count as newer. */
const telling = {
  kind: { not: 'RFQ' },
  senderId: { not: null },
  OR: [{ text: { not: null } }, { kind: 'SPEC' }, { files: { some: { mime: { startsWith: 'image/' } } } }],
} as const satisfies Prisma.MessageWhereInput;

/**
 * Draws the product as it is described in the chat, and again when the description changes, without anybody asking.
 * A cheap text model reads along and decides. It never sees a price, an approval or an order through this: the
 * result is a labelled concept in the design list, like one a person asked for.
 */
@Injectable()
export class AutoPictures implements OnModuleInit {
  private readonly log = new Logger('Pictures');
  /** Shorter in tests. */
  quiet = QUIET;
  nextTry = NEXT_TRY;
  constructor(
    @InjectQueue(AUTO_PICTURE_QUEUE) private readonly queue: Queue<LookJob>, @Inject(ENV) private readonly env: Env, private readonly prisma: PrismaService, private readonly ai: AiService,
    private readonly chat: ChatService, private readonly contexts: AssistContextService, private readonly designs: DesignsService,
  ) {}

  onModuleInit() { if (this.env.AI_AUTO_PICTURES && this.ai.available) this.chat.onHeard((m) => this.heard(m)); }

  private heard(m: Heard) {
    if (!m.senderId || !m.senderOrgId || !(m.text || m.kind === 'SPEC' || m.kind === 'RFQ' || m.hasPicture)) return;
    const job: LookJob = { conversationId: m.conversationId, seq: m.seq, by: { userId: m.senderId, orgId: m.senderOrgId }, rfq: m.kind === 'RFQ' };
    this.queue.add('look', job, { jobId: `${m.conversationId}-${m.seq}`, delay: this.quiet, attempts: 1, removeOnComplete: true, removeOnFail: true })
      .catch((e: Error) => this.log.warn(`queue unavailable: ${e.message}`));
  }

  /** The same company wrote again: that look is on the way and sees this message too. The other company's look does not count, since it draws nothing for this one. */
  private async outdated({ conversationId, seq, by }: LookJob) {
    return (await this.prisma.message.count({ where: { conversationId, seq: { gt: seq }, ...telling, senderOrgId: by.orgId } })) > 0;
  }

  /** Whether this company can pay for a picture: 'wait' when only pictures in progress stand in the way, which hold back more than they will cost. */
  private async means(orgId: string): Promise<'yes' | 'wait' | 'no'> {
    const pending = await this.designs.pendingOf(this.prisma, orgId);
    if (await this.ai.hasRoomForPicture({ orgId }, pending)) return 'yes';
    return pending ? 'wait' : 'no';
  }

  /** 'wait' while a picture of this conversation is still being drawn, or its money is not settled. 'again' when the chat was read, and paid for, but the picture has to be decided once more. */
  async look(job: LookJob): Promise<'done' | 'wait' | 'again'> {
    const { conversationId, by } = job;
    if (await this.outdated(job)) return 'done';
    if (await this.prisma.designVersion.count({ where: { design: { conversationId }, status: 'GENERATING' } })) return 'wait';
    const conversation = await this.prisma.conversation.findUnique({ where: { id: conversationId } });
    if (!conversation) return 'done';
    // One request can go to ten suppliers. The same product is not drawn ten times: it is drawn where the buyer goes on talking.
    if (job.rfq && conversation.rfqId && (await this.prisma.conversation.count({ where: { rfqId: conversation.rfqId } })) > 1) return 'done';
    // Not worth reading along when the picture could not be paid for.
    const means = await this.means(by.orgId);
    if (means !== 'yes') return means === 'wait' ? 'wait' : 'done';
    const count = () => this.prisma.designVersion.count({ where: { design: { conversationId } } });
    const before = await count();

    const image = { conversationId, mime: { startsWith: 'image/' }, message: { isNot: null } } as const;
    const [writer, designs, files] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: by.userId }, select: { locale: true } }),
      this.prisma.design.findMany({ where: { conversationId, versions: { some: { source: 'AI' } } }, orderBy: { createdAt: 'desc' }, take: PICTURES + 1, include: { versions: { orderBy: { version: 'asc' } } } }),
      this.prisma.fileAsset.findMany({ where: image, orderBy: { createdAt: 'desc' }, take: 20, select: { id: true, message: { select: { seq: true, senderOrgId: true } } } }),
    ]);
    if (!writer) return 'done';
    const locale = asLocale(writer.locale) ?? 'en';
    const drawn = designs.slice(0, PICTURES).map((d, i) => {
      const ready = d.versions.filter((v) => v.status === 'READY');
      const base = ready.findLast((v) => v.fileId);
      const steps: typeof ready = [];
      for (let v = base; v && !steps.includes(v); v = ready.find((x) => x.id === v!.baseVersionId)) steps.unshift(v);
      const later = d.versions.filter((v) => v.version > (base?.version ?? 0) && v.status === 'FAILED');
      const words = (versions: typeof ready) => versions.map((v) => v.instructions || 'A person shared a picture of their own.');
      return {
        designId: d.id, title: d.title, baseVersionId: base?.id ?? null, versions: d.versions, givenUp: later.filter((v) => v.automatic).length >= FAILURES,
        facts: { title: d.title, requests: words([...steps.slice(0, 1), ...steps.slice(1).slice(i < IN_FULL ? 1 - REQUESTS : -1)]), aside: words(ready.filter((v) => !steps.includes(v)).slice(-IN_FULL)), failed: words(later.slice(-IN_FULL)) },
      };
    });

    const side = conversation.buyerOrgId === by.orgId ? ('BUYER' as const) : ('SUPPLIER' as const);
    const ctx = await this.contexts.build({ conversation, side, otherOrgId: side === 'BUYER' ? conversation.supplierOrgId : conversation.buyerOrgId });
    for (const v of drawn.flatMap((d) => d.versions)) ctx.shown.add(v.instructions, asLocale(v.locale), { seq: null, at: v.createdAt });
    const attached = [...new Set(files.map((f) => f.message!.seq))].map((seq) => {
      const here = files.filter((f) => f.message!.seq === seq);
      return { seq, side: here[0]!.message!.senderOrgId === conversation.buyerOrgId ? ('BUYER' as const) : ('SUPPLIER' as const), count: here.length };
    });
    const saved = (await this.saves(conversationId)).slice(0, 5).reverse().map((x) => ({ seq: x.seq, side: x.senderOrgId === conversation.buyerOrgId ? ('BUYER' as const) : ('SUPPLIER' as const), changed: x.changed }));
    const { draw } = await this.ai.structured({
      feature: 'watch', name: 'auto_picture', schema: pictureAnswer, actor: by, think: true, maxOutputTokens: 4000,
      system: pictureSystem(locale), user: [ctx.prompt, pictureFacts(drawn.map((d) => d.facts), attached, saved)].join('\n\n'),
    });
    // Reading takes a few seconds. If the description went on meanwhile, this answer is already old.
    if (!draw.length || (await this.outdated(job))) return 'done';
    // The other side's look, or a person, was faster: decide again with that picture in view. Only the
    // first time, so that designs added on the other side cannot hold the picture back.
    if (!job.readings && (await count()) !== before) return 'again';

    const done = new Set<string>();
    for (const d of draw.slice(0, AT_ONCE)) {
      const current = d.picture === null ? null : drawn[d.picture - 1];
      if (current === undefined || (current && (current.givenUp || done.has(current.designId)))) continue;
      if (!current && designs.length > PICTURES) continue;
      if (current) done.add(current.designId);
      // A size nobody mentioned must not appear under a picture as if it had been agreed.
      const instructions = keepSentences(d.description, locale, (s) => !ctx.shown.hasUnknown(s, locale)).trim();
      const title = current?.title ?? d.title.trim();
      if (instructions.length < 3 || !title) continue;
      const wanted = files.filter((f) => d.references.includes(f.message!.seq)).slice(0, current?.baseVersionId ? REFERENCES - 1 : REFERENCES).map((f) => f.id);
      const seen = d.because !== null && (ctx.seqs.has(d.because) || attached.some((a) => a.seq === d.because) || saved.some((x) => x.seq === d.because));
      if ((d.because !== null && !seen) || !(await this.ownWish(conversationId, by.orgId, d.because))) continue;
      const made = await this.designs.drawFromChat(conversationId, by, { title: title.slice(0, 120), instructions: instructions.slice(0, 2000), locale, referenceFileIds: wanted }, current).catch((e: unknown) => {
        if (e instanceof AppError && e.code === 'RATE_LIMITED') return 'no' as const;
        throw e;
      });
      // The rest is decided again once the money for the pictures in progress is settled.
      if (made === 'wait') return 'again';
    }
    return 'done';
  }

  /** When something visible on the requirement sheet was saved, newest first. A request for quotation brings its own first sheet. */
  private async saves(conversationId: string) {
    const rows = await this.prisma.message.findMany({ where: { conversationId, kind: { in: ['SPEC', 'RFQ'] } }, orderBy: { seq: 'desc' }, take: 50, select: { seq: true, kind: true, senderOrgId: true, payload: true } });
    return rows.map((m) => ({ seq: m.seq, senderOrgId: m.senderOrgId, changed: m.kind === 'RFQ' ? VISIBLE : ((m.payload as { changed?: string[] }).changed ?? []).filter((f) => VISIBLE.includes(f)) })).filter((m) => m.changed.length);
  }

  /**
   * Whether the writer's own company asked for it. The model names the message, but its word alone never charges
   * anybody: whatever it answers, the only company that can pay is the one whose person has just written.
   */
  private async ownWish(conversationId: string, orgId: string, seq: number | null): Promise<boolean> {
    if (seq !== null) return (await this.prisma.message.count({ where: { conversationId, seq, senderOrgId: orgId } })) > 0;
    // The sheet speaks for whoever last changed something on it that can be seen.
    const last = (await this.saves(conversationId))[0];
    return last?.senderOrgId === orgId;
  }
}

@Processor(AUTO_PICTURE_QUEUE, { concurrency: 4 })
export class AutoPictureWorker extends WorkerHost {
  private readonly log = new Logger('Pictures');
  constructor(private readonly pictures: AutoPictures) { super(); }
  async process(job: Job<LookJob>, token?: string) {
    try {
      const result = await this.pictures.look(job.data);
      if (result === 'done' || Date.now() - job.timestamp > PATIENCE) return;
      if (result === 'again') {
        const readings = (job.data.readings ?? 0) + 1;
        if (readings >= READINGS) return;
        await job.updateData({ ...job.data, readings });
      }
    } catch (e) {
      // Nobody asked for this picture, so nobody is told that it did not come. The next message is another chance.
      this.log.warn(`look ${job.data.conversationId}: ${e instanceof AppError ? e.code : (e as Error).message}`);
      return;
    }
    await job.moveToDelayed(Date.now() + this.pictures.nextTry, token);
    throw new DelayedError();
  }
}
