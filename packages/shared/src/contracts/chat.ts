import { z } from 'zod';
import type { Locale } from '../locale.js';
import type { Figure } from '../figures.js';
import { idSchema, localeSchema, type LocalizedText } from './common.js';
import type { ImageView, Picture, SupplierRef } from './catalog.js';
import type { DesignVersionView, DesignView, QuoteView, RfqCardView, SpecFields, SpecView } from './deals.js';

/*
 * GET  /conversations?archived&q        -> ConversationRow[]           newest first, max 200
 * POST /conversations                   StartConversationInput -> ConversationDetail   (buyer; reuses an open one for the same product)
 *                                       With orderId either company of that order may call it, and always gets the order's one conversation.
 * GET  /conversations/:id               -> ConversationDetail
 * PATCH /conversations/:id              { archived?: boolean, subject?: string } -> ConversationDetail   archiving is for the caller's company only; a new message brings the chat back
 * GET  /conversations/:id/messages?before=seq&after=seq&limit=50 -> MessagePage   ascending seq
 * GET  /conversations/:id/messages?ids=a,b,c -> MessagePage               those messages, up to 100, ascending seq. Ids from elsewhere are left out. hasMoreBefore is always false. Not with before or after.
 * POST /conversations/:id/messages      SendMessageInput -> MessageView    idempotent on clientId. seenSeq moves the read mark; see SendMessageInput
 * POST /conversations/:id/read          { seq } -> {ok}                    never moves backwards
 * POST /conversations/:id/files         multipart "file" -> UploadedFile   then send with fileIds
 * POST /messages/:id/translate          { locale } -> TranslationView      retry or request one more language, also when the message's own language is unknown
 * PUT  /messages/:id/translation        CorrectTranslationInput -> TranslationView
 * GET  /messages/search?q&conversationId -> MessageHit[]                   searches originals and translations
 * POST /conversations/:id/assist        AssistInput -> AssistResult        only the asker sees it
 * GET  /files/:id                       -> bytes; private files need conversation access
 * POST /realtime/ticket                 -> { ticket }                      single use, 30 s, for the socket handshake
 * GET  /notifications, POST /notifications/read { ids?: string[] }  -> NotificationView[], {ok}
 */

export const MAX_MESSAGE_LENGTH = 5000;
export const MAX_FILES_PER_MESSAGE = 10;

export type MessageKind = 'TEXT' | 'FILE' | 'PRODUCT' | 'RFQ' | 'SPEC' | 'QUOTE' | 'SAMPLE_REQUEST' | 'DESIGN' | 'ORDER' | 'SYSTEM';
export type TranslationStatus = 'PENDING' | 'DONE' | 'NEEDS_REVIEW' | 'FAILED' | 'UNAVAILABLE';

export interface TranslationView {
  locale: Locale;
  status: TranslationStatus;
  /** What to show: the correction if a person made one, else the machine text. */
  text: string | null;
  machineText: string | null;
  correctedBy: string | null;
  /** Company of the person who corrected it, so readers can see which side changed the words. */
  correctedByOrgId: string | null;
  figures: Figure[];
  issues: { missing: Figure[]; unexpected: Figure[] } | null;
}

export interface FileView { id: string; url: string; name: string; mime: string; size: number; width: number | null; height: number | null; isAi: boolean }

/** Live content for card messages, joined by the server from the record itself. */
export type MessageCard =
  | { type: 'PRODUCT'; product: { id: string; slug: string; title: LocalizedText; image: ImageView | null; moq: number } | null }
  /** The message text is the whole request: its title, an empty line, its details. Requests sent before 2026-12-25 have only the title, and the details as the next message. */
  | { type: 'RFQ'; rfq: RfqCardView | null; fieldTranslations: SpecView['translations'] }
  | { type: 'SPEC'; spec: SpecView | null; changed: (keyof SpecFields)[] }
  | { type: 'QUOTE'; quote: QuoteView | null; version: number }
  | { type: 'SAMPLE_REQUEST'; productTitle: LocalizedText; quantity: number; note: string | null }
  | { type: 'DESIGN'; design: DesignView | null; version: DesignVersionView | null }
  | { type: 'ORDER'; order: { id: string; number: string; status: string; total: number; currency: string; title: LocalizedText; itemCount: number } | null };

/** Things that happened, turned into a sentence in the reader's language. */
export const SYSTEM_EVENTS = [
  'CONVERSATION_STARTED', 'QUOTE_ACCEPTED', 'QUOTE_DECLINED', 'QUOTE_WITHDRAWN', 'DESIGN_APPROVED', 'DESIGN_AGREED',
  'ORDER_CREATED', 'PAYMENT_MADE', 'ORDER_STAGE', 'ORDER_CANCELLED', 'MEMBER_JOINED',
] as const;
export type SystemEvent = (typeof SYSTEM_EVENTS)[number];
/** `label`, `stage`, `amount` and `currency` are codes and numbers. Each screen words them for its reader. */
export interface SystemNote { event: SystemEvent; params: Record<string, string | number> }

export interface MessageView {
  id: string;
  conversationId: string;
  seq: number;
  clientId: string;
  kind: MessageKind;
  sender: { id: string; name: string } | null;
  senderOrgId: string | null;
  text: string | null;
  locale: Locale | null;
  figures: Figure[];
  translations: Partial<Record<Locale, TranslationView>>;
  files: FileView[];
  card: MessageCard | null;
  system: SystemNote | null;
  replyTo: { id: string; seq: number; senderName: string | null; /** The words as typed. */ excerpt: string; /** The same excerpt in the languages it has been translated into. */ translations: LocalizedText } | null;
  createdAt: string;
}

export interface MessagePage { items: MessageView[]; hasMoreBefore: boolean; lastSeq: number }

export interface ConversationRow {
  id: string;
  subject: string;
  other: { orgId: string; name: string; names: LocalizedText; slug: string | null; country: string; verified: boolean; online: boolean; isDemo: boolean };
  productImage: Picture | null;
  lastMessage: { seq: number; kind: MessageKind; text: string | null; translations: LocalizedText; system: SystemNote | null; senderOrgId: string | null; at: string } | null;
  unread: number;
  /** The latest open quote or active order, for the list badge. */
  stage: 'TALKING' | 'QUOTED' | 'ORDERED';
  archived: boolean;
  lastMessageAt: string;
}

export interface Participant { userId: string; orgId: string; name: string; locale: Locale; lastReadSeq: number; online: boolean }

export interface ConversationDetail {
  id: string;
  subject: string;
  buyer: { id: string; name: string; names: LocalizedText; country: string };
  supplier: SupplierRef & { responseMinutes: number | null };
  mySide: 'BUYER' | 'SUPPLIER';
  participants: Participant[];
  product: { id: string; slug: string; title: LocalizedText; image: ImageView | null; moq: number; currency: string; priceTiers: { minQty: number; unitPrice: number }[]; samplePrice: number | null; customizable: boolean } | null;
  rfqId: string | null;
  spec: SpecView | null;
  quotes: QuoteView[];
  designs: DesignView[];
  /** Pictures drawn from what is said here, without anybody asking. PAUSED: today's AI limit is reached, my company's or the site's. */
  autoPictures: 'ON' | 'PAUSED' | 'OFF';
  orders: { id: string; number: string; status: string; total: number; currency: string }[];
  lastSeq: number;
  archived: boolean;
  isDemo: boolean;
}

/** No colon: ids starting "srv:" belong to messages the server writes itself. */
export const clientIdSchema = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);

export const startConversationSchema = z
  .object({
    supplierOrgId: idSchema.optional(),
    productId: idSchema.optional(),
    /** An order between the two companies. It says who the other company is, so it stands alone. */
    orderId: idSchema.optional(),
    text: z.string().trim().max(MAX_MESSAGE_LENGTH).optional(),
    clientId: clientIdSchema,
  })
  .refine((v) => v.supplierOrgId || v.productId || v.orderId, { path: ['supplierOrgId'], message: 'Choose a supplier, product or order' })
  .refine((v) => !v.orderId || (!v.supplierOrgId && !v.productId), { path: ['orderId'], message: 'An order already names the company and the products' });
export type StartConversationInput = z.input<typeof startConversationSchema>;

export const sendMessageSchema = z
  .object({
    clientId: clientIdSchema,
    text: z.string().trim().max(MAX_MESSAGE_LENGTH).optional(),
    fileIds: z.array(idSchema).max(MAX_FILES_PER_MESSAGE).optional(),
    replyToId: idSchema.optional(),
    /** The last seq this person had on screen when they sent it. Everything up to it counts as read. Without it, the read mark only moves when nothing from the other company is unread. */
    seenSeq: z.int().min(0).optional(),
    productId: idSchema.optional(),
    sampleRequest: z.object({ productId: idSchema, quantity: z.int().min(1).max(100), note: z.string().trim().max(1000).optional() }).optional(),
  })
  .refine((v) => v.text || v.fileIds?.length || v.productId || v.sampleRequest, { path: ['text'], message: 'Write a message or attach a file' });
export type SendMessageInput = z.input<typeof sendMessageSchema>;

export const readSchema = z.object({ seq: z.int().min(0) });
export const translateSchema = z.object({ locale: localeSchema });
export const correctTranslationSchema = z.object({ locale: localeSchema, text: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH * 2) });
export type CorrectTranslationInput = z.input<typeof correctTranslationSchema>;
export const updateConversationSchema = z.object({ archived: z.boolean().optional(), subject: z.string().trim().min(1).max(200).optional() });

export interface MessageHit { messageId: string; conversationId: string; seq: number; subject: string; otherName: string; text: string; translation: string | null; at: string }

export const ASSIST_TASKS = ['SUMMARIZE', 'EXTRACT_SPEC', 'QUESTIONS', 'DRAFT_REPLY', 'EXPLAIN', 'DRAFT_QUOTE'] as const;
export type AssistTask = (typeof ASSIST_TASKS)[number];
export const assistSchema = z.object({
  task: z.enum(ASSIST_TASKS),
  /** Language of the answer: the asker's own. */
  locale: localeSchema,
  /** DRAFT_REPLY: what to say, roughly. EXPLAIN: the term or sentence. */
  input: z.string().trim().max(2000).optional(),
});
export type AssistInput = z.input<typeof assistSchema>;

/** Terms of a quotation that the assistant looks for in the chat. */
export const ASSIST_QUOTE_FIELDS = ['currency', 'items', 'fees', 'shippingCost', 'incoterm', 'incotermPlace', 'leadTimeDays', 'validUntil', 'milestones'] as const;
export type AssistQuoteField = (typeof ASSIST_QUOTE_FIELDS)[number];
/** An item's quantity or unitPrice of 0 was not in the chat either. */
export type AssistQuote = Omit<import('./deals.js').QuoteDraft, 'validUntil'> & {
  /** A calendar day, yyyy-mm-dd, as it was said. Put it straight into the date field; it becomes a moment only when the offer is sent. */
  validUntil?: string;
};

/** Every variant is a suggestion. Nothing here changes a deal until a person sends or saves it. */
export type AssistResult =
  | { task: 'SUMMARIZE'; summary: string; agreed: string[]; open: string[]; mismatches: { about: string; buyer: string; supplier: string }[] }
  | { task: 'EXTRACT_SPEC'; fields: SpecFields; evidence: { field: string; seq: number }[]; unclear: string[] }
  | { task: 'QUESTIONS'; questions: string[] }
  | { task: 'DRAFT_REPLY'; text: string }
  | { task: 'EXPLAIN'; term: string; explanation: string; example: string | null }
  /**
   * `notInChat` names every term the draft does not carry, plus `fees` when one was mentioned without an amount.
   * Whatever a form puts there is its own default and must not look agreed. `missing` says the same in the asker's language, for reading.
   */
  | { task: 'DRAFT_QUOTE'; quote: AssistQuote; missing: string[]; notInChat: AssistQuoteField[] };

export interface NotificationView { id: string; type: NotificationType; params: Record<string, string | number>; href: string | null; read: boolean; createdAt: string }
export const NOTIFICATION_TYPES = [
  'NEW_MESSAGE', 'NEW_CONVERSATION', 'RFQ_RECEIVED', 'QUOTE_RECEIVED', 'QUOTE_ACCEPTED', 'QUOTE_DECLINED',
  'DESIGN_READY', 'DESIGN_APPROVED', 'ORDER_PLACED', 'ORDER_UPDATED', 'PAYMENT_MADE', 'VERIFICATION_RESULT', 'PRODUCT_BLOCKED', 'COMPANY_SUSPENDED', 'COMPANY_REOPENED',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

// ------------------------------------------------------------------ realtime

/** Socket.IO. Connect to NEXT_PUBLIC_WS_URL with auth: { ticket }. The server joins you to your user and company rooms. */
export interface ServerToClientEvents {
  /** New message, or one whose card changed. Upsert by id. */
  'message:upsert': (message: MessageView) => void;
  'translation:update': (e: { conversationId: string; messageId: string; translation: TranslationView }) => void;
  'conversation:read': (e: { conversationId: string; userId: string; orgId: string; seq: number }) => void;
  'conversation:typing': (e: { conversationId: string; userId: string; orgId: string; name: string; typing: boolean }) => void;
  /** Quote, spec, design, order or participants changed: refetch the conversation detail. */
  'conversation:changed': (e: { conversationId: string }) => void;
  /** Anything about an order changed, whichever side did it: refetch it. */
  'order:changed': (e: { orderId: string }) => void;
  'presence': (e: { orgId: string; online: boolean }) => void;
  'notification': (n: NotificationView) => void;
}
export interface ClientToServerEvents {
  'conversation:typing': (e: { conversationId: string; typing: boolean }) => void;
}
