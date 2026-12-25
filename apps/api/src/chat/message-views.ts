import { Injectable } from '@nestjs/common';
import { extractFigures, type Figure, type Locale, type LocalizedText, type MessageCard, type MessageKind, type MessageView, type SpecFields, type SpecView, type SystemEvent, type SystemNote, type TranslationView } from '@zelo/shared';
import { PrismaService } from '../core/prisma.js';
import { asLocale, imageView, text, titleOf } from '../core/views.js';
import { designInclude, designView, quoteInclude, quoteView, rfqCardView, specView, type People } from '../deals/deal-views.js';
import { fileView } from '../files/files.service.js';
import type { Prisma } from '../generated/prisma/client.js';

export const messageInclude = {
  sender: { select: { id: true, name: true } },
  conversation: { select: { buyerOrgId: true, supplierOrgId: true } },
  translations: true,
  files: { orderBy: { createdAt: 'asc' } },
  replyTo: { select: { id: true, seq: true, text: true, sender: { select: { name: true } }, translations: { select: { locale: true, text: true, correctedText: true } } } },
} as const satisfies Prisma.MessageInclude;
export type MessageRow = Prisma.MessageGetPayload<{ include: typeof messageInclude }>;

export function translationView(t: Prisma.MessageTranslationGetPayload<object>, correctorName: string | null = null): TranslationView {
  const locale = asLocale(t.locale) ?? 'en';
  const shown = t.correctedText ?? t.text;
  return {
    locale, status: t.status, text: shown, machineText: t.text, correctedBy: t.correctedText ? (correctorName ?? '') : null, correctedByOrgId: t.correctedText ? t.correctedByOrgId : null,
    figures: shown ? extractFigures(shown, locale) : [], // Kept for corrections too: a person can also type a wrong number.
    issues: (t.figureIssues as TranslationView['issues']) ?? null,
  };
}

const excerpt = (words: string | null) => (words ?? '').slice(0, 140);
/** What readers of each language see: the correction where a person made one. */
export function wordsByLocale(translations: { locale: string; text: string | null; correctedText: string | null }[], cut = (words: string) => words): LocalizedText {
  return Object.fromEntries(translations.flatMap((t) => { const s = t.correctedText ?? t.text; return s ? [[t.locale, cut(s)]] : []; }));
}

/** What a system line is about. Lists need it too, so that they can say what happened and not just that something did. */
export function systemNote(m: { kind: MessageKind; payload: Prisma.JsonValue }): SystemNote | null {
  if (m.kind !== 'SYSTEM') return null;
  const { event, params } = m.payload as unknown as { event: SystemEvent; params?: SystemNote['params'] };
  return { event, params: params ?? {} };
}

/** Builds complete messages, loading every card's live record in one query per kind. */
@Injectable()
export class MessageViews {
  constructor(private readonly prisma: PrismaService) {}

  /** Names, and which of the two companies each person belongs to. */
  async people(ids: Iterable<string | null | undefined>, orgIds: string[] = []): Promise<{ names: People; orgOf: Map<string, string> }> {
    const wanted = [...new Set([...ids].filter((x): x is string => !!x))];
    if (!wanted.length) return { names: new Map(), orgOf: new Map() };
    const users = await this.prisma.user.findMany({ where: { id: { in: wanted } }, select: { id: true, name: true, memberships: { select: { orgId: true }, where: orgIds.length ? { orgId: { in: orgIds } } : undefined } } });
    return { names: new Map(users.map((u) => [u.id, u.name])), orgOf: new Map(users.flatMap((u) => (u.memberships[0] ? [[u.id, u.memberships[0].orgId] as const] : []))) };
  }

  async build(rows: MessageRow[]): Promise<MessageView[]> {
    const refs = (kind: MessageKind) => rows.filter((r) => r.kind === kind && r.refId).map((r) => r.refId!);
    const some = <T>(ids: string[], load: (ids: string[]) => Promise<T[]>): Promise<T[]> => (ids.length ? load([...new Set(ids)]) : Promise.resolve([]));
    const p = this.prisma;
    const [products, rfqs, specs, quotes, versions, orders] = await Promise.all([
      some([...refs('PRODUCT'), ...refs('SAMPLE_REQUEST')], (ids) => p.product.findMany({ where: { id: { in: ids } }, include: { translations: { select: { locale: true, title: true } }, images: { orderBy: { sortOrder: 'asc' }, take: 1 } } })),
      some(refs('RFQ'), (ids) => p.rfq.findMany({ where: { id: { in: ids } } })),
      some(refs('SPEC'), (ids) => p.specRevision.findMany({ where: { id: { in: ids } } })),
      some(refs('QUOTE'), (ids) => p.quote.findMany({ where: { id: { in: ids } }, include: quoteInclude })),
      some(refs('DESIGN'), (ids) => p.designVersion.findMany({ where: { id: { in: ids } }, select: { id: true, design: { include: designInclude } } })),
      some(refs('ORDER'), (ids) => p.order.findMany({ where: { id: { in: ids } }, select: { id: true, number: true, status: true, total: true, currency: true, items: { orderBy: { id: 'asc' }, select: { title: true } } } })),
    ]);
    // A request's details became version 1 of the details sheet, which is where their translations are.
    const firstSheets = await some(rows.filter((r) => r.kind === 'RFQ').map((r) => r.conversationId), (ids) => p.specRevision.findMany({ where: { conversationId: { in: ids }, version: 1 }, select: { conversationId: true, translations: true } }));
    const orgIds = [...new Set(rows.flatMap((r) => [r.conversation.buyerOrgId, r.conversation.supplierOrgId]))];
    const { names, orgOf } = await this.people([
      ...specs.map((s) => s.createdById), ...quotes.flatMap((q) => q.revisions.map((r) => r.createdById)), ...versions.flatMap((v) => v.design.versions.map((x) => x.createdById)),
      ...rows.flatMap((r) => r.translations.map((t) => t.correctedBy)),
    ], orgIds);
    const by = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]));
    const maps = { product: by(products), rfq: by(rfqs), spec: by(specs), quote: by(quotes), version: by(versions), order: by(orders) };

    const card = (r: MessageRow): MessageCard | null => {
      const payload = r.payload as Record<string, unknown>;
      const id = r.refId ?? '';
      switch (r.kind) {
        case 'PRODUCT': { const x = maps.product.get(id); return { type: 'PRODUCT', product: x ? { id: x.id, slug: x.slug, title: titleOf(x.translations), image: imageView(x.images[0]), moq: x.moq } : null }; }
        case 'SAMPLE_REQUEST': { const x = maps.product.get(id); return { type: 'SAMPLE_REQUEST', productTitle: x ? titleOf(x.translations) : text(payload.title), quantity: Number(payload.quantity ?? 1), note: (payload.note as string | undefined) ?? null }; }
        case 'RFQ': { const x = maps.rfq.get(id); return { type: 'RFQ', rfq: x ? rfqCardView(x) : null, fieldTranslations: (firstSheets.find((s) => s.conversationId === r.conversationId)?.translations ?? {}) as SpecView['translations'] }; }
        case 'SPEC': { const x = maps.spec.get(id); return { type: 'SPEC', spec: x ? specView(x, names, orgOf) : null, changed: (payload.changed as (keyof SpecFields)[] | undefined) ?? [] }; }
        case 'QUOTE': { const x = maps.quote.get(id); return { type: 'QUOTE', quote: x ? quoteView(x, names) : null, version: Number(payload.version ?? 1) }; }
        case 'DESIGN': {
          const x = maps.version.get(id);
          const design = x ? designView(x.design, names, orgOf) : null;
          return { type: 'DESIGN', design, version: design?.versions.find((v) => v.id === id) ?? null };
        }
        case 'ORDER': { const x = maps.order.get(id); return { type: 'ORDER', order: x ? { id: x.id, number: x.number, status: x.status, total: x.total, currency: x.currency, title: text(x.items[0]?.title), itemCount: x.items.length } : null }; }
        default: return null;
      }
    };

    return rows.map((r): MessageView => ({
      id: r.id, conversationId: r.conversationId, seq: r.seq, clientId: r.clientId, kind: r.kind, sender: r.sender, senderOrgId: r.senderOrgId, text: r.text, locale: asLocale(r.locale),
      figures: r.figures as unknown as Figure[],
      translations: Object.fromEntries(r.translations.map((t) => [t.locale, translationView(t, t.correctedBy ? names.get(t.correctedBy) : null)])) as Partial<Record<Locale, TranslationView>>,
      files: r.files.map(fileView), card: card(r),
      system: systemNote(r),
      replyTo: r.replyTo ? { id: r.replyTo.id, seq: r.replyTo.seq, senderName: r.replyTo.sender?.name ?? null, excerpt: excerpt(r.replyTo.text), translations: wordsByLocale(r.replyTo.translations, excerpt) } : null,
      createdAt: r.createdAt.toISOString(),
    }));
  }
}
