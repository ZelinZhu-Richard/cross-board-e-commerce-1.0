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
interface Writer { userId: string; orgId: string }
/** `by` wrote the message that set it off. Reading it costs their company next to nothing; the picture is paid for by whoever described it. */
export interface LookJob { conversationId: string; seq: number; by: Writer; rfq?: boolean }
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

/** What can describe a product and has a look of its own: words, a picture or the details sheet. A request for quotation may not get one, so it does not count as newer. */
const telling = {
  kind: { not: 'RFQ' },
  senderId: { not: null }, senderOrgId: { not: null },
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

  /** Something newer was said: its own look is on the way and sees this message too. */
  private async outdated({ conversationId, seq }: LookJob) {
    return (await this.prisma.message.count({ where: { conversationId, seq: { gt: seq }, ...telling } })) > 0;
  }

  /** Whether this company can pay for a picture: 'wait' when only pictures in progress stand in the way, which hold back more than they will cost. */
  private async means(orgId: string): Promise<'yes' | 'wait' | 'no'> {
    const pending = await this.designs.pendingOf(this.prisma, orgId);
    if (await this.ai.hasRoomForPicture({ orgId }, pending)) return 'yes';
    return pending ? 'wait' : 'no';
  }

  /** 'wait' while a picture of this conversation is still being drawn, or its money is not settled. */
  async look(job: LookJob): Promise<'done' | 'wait'> {
    const { conversationId, by } = job;
    if (await this.outdated(job)) return 'done';
    if (await this.prisma.designVersion.count({ where: { design: { conversationId }, status: 'GENERATING' } })) return 'wait';
    const conversation = await this.prisma.conversation.findUnique({ where: { id: conversationId } });
    if (!conversation) return 'done';
    // One request can go to ten suppliers. The same product is not drawn ten times: it is drawn where the talk goes on.
    if (job.rfq && conversation.rfqId && (await this.prisma.conversation.count({ where: { rfqId: conversation.rfqId } })) > 1) return 'done';
    // Not worth reading along when neither side could pay for a picture.
    const otherOrgId = conversation.buyerOrgId === by.orgId ? conversation.supplierOrgId : conversation.buyerOrgId;
    const [mine, theirs] = await Promise.all([this.means(by.orgId), this.means(otherOrgId)]);
    if (mine !== 'yes' && theirs !== 'yes') return mine === 'wait' || theirs === 'wait' ? 'wait' : 'done';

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
    const ctx = await this.contexts.build({ conversation, side, otherOrgId });
    for (const v of drawn.flatMap((d) => d.versions)) ctx.shown.add(v.instructions, asLocale(v.locale), { seq: null, at: v.createdAt });
    const attached = [...new Set(files.map((f) => f.message!.seq))].map((seq) => {
      const here = files.filter((f) => f.message!.seq === seq);
      return { seq, side: here[0]!.message!.senderOrgId === conversation.buyerOrgId ? ('BUYER' as const) : ('SUPPLIER' as const), count: here.length };
    });
    const { draw } = await this.ai.structured({
      feature: 'watch', name: 'auto_picture', schema: pictureAnswer, actor: mine === 'yes' ? by : { orgId: otherOrgId }, maxOutputTokens: 2000,
      system: pictureSystem(locale), user: [ctx.prompt, pictureFacts(drawn.map((d) => d.facts), attached)].join('\n\n'),
    });
    // Reading takes a few seconds. If the description went on meanwhile, this answer is already old.
    if (!draw.length || (await this.outdated(job))) return 'done';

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
      const seen = d.because !== null && (ctx.seqs.has(d.because) || attached.some((a) => a.seq === d.because));
      const payer = (await this.describer(conversation, seen ? d.because : null)) ?? by;
      const made = await this.designs.drawFromChat(conversationId, payer, { title: title.slice(0, 120), instructions: instructions.slice(0, 2000), locale, referenceFileIds: wanted }, current).catch((e: unknown) => {
        if (e instanceof AppError && e.code === 'RATE_LIMITED') return 'no' as const;
        throw e;
      });
      // The rest is decided again once the money for the pictures in progress is settled.
      if (made === 'wait') return 'wait';
    }
    return 'done';
  }

  /** Who described it, so that nobody can spend the other company's allowance: the writer of that message, else whoever last saved the sheet, else the buyer. */
  private async describer(c: { id: string; buyerOrgId: string }, seq: number | null): Promise<Writer | null> {
    const find = (where: Prisma.MessageWhereInput) => this.prisma.message.findFirst({ where: { conversationId: c.id, senderId: { not: null }, senderOrgId: { not: null }, ...where }, orderBy: { seq: 'desc' }, select: { senderId: true, senderOrgId: true } });
    const m = (seq !== null && (await find({ seq }))) || (await find({ kind: 'SPEC' })) || (await find({ senderOrgId: c.buyerOrgId }));
    return m ? { userId: m.senderId!, orgId: m.senderOrgId! } : null;
  }
}

@Processor(AUTO_PICTURE_QUEUE, { concurrency: 4 })
export class AutoPictureWorker extends WorkerHost {
  private readonly log = new Logger('Pictures');
  constructor(private readonly pictures: AutoPictures) { super(); }
  async process(job: Job<LookJob>, token?: string) {
    try {
      if ((await this.pictures.look(job.data)) === 'done' || Date.now() - job.timestamp > PATIENCE) return;
    } catch (e) {
      // Nobody asked for this picture, so nobody is told that it did not come. The next message is another chance.
      this.log.warn(`look ${job.data.conversationId}: ${e instanceof AppError ? e.code : (e as Error).message}`);
      return;
    }
    await job.moveToDelayed(Date.now() + this.pictures.nextTry, token);
    throw new DelayedError();
  }
}
