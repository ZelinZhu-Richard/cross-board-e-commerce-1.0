'use client';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { FileText, LoaderCircle, Paperclip, SendHorizontal, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { CHAT_FILE_ACCEPT, MAX_FILES_PER_MESSAGE, MAX_MESSAGE_LENGTH, type Locale, type MessageView, type SendMessageInput } from '@zelo/shared';
import { dropDraft, readDraft, writeDraft } from '@/lib/drafts';
import { uploadTo } from '@/lib/upload';
import { IconButton } from '@/components/ui/button';
import { useToast } from '@/components/ui/feedback';
import { AiMark } from '@/components/ui/misc';
import { useMe } from '@/components/shell/preferences';
import { useRealtime } from '@/components/shell/realtime';
import { attach, attached, useAttached, type Attachment } from './attachments';

/** Words, and files already on the server, to add to what is in the box. */
export interface Insert { text: string; files?: Attachment[]; at: number }

export function Composer({ conversationId, replyTo, onCancelReply, insert, onSend }: { conversationId: string; replyTo: MessageView | null; onCancelReply: () => void; insert: Insert | null; onSend: (m: Omit<SendMessageInput, 'clientId' | 'fileIds'>, files: readonly Attachment[]) => Promise<void> }) {
  const t = useTranslations('chat.composer');
  const locale = useLocale() as Locale;
  const toast = useToast();
  const { socket } = useRealtime();
  const myId = useMe()!.id;
  const key = `${myId}:${conversationId}`;
  const draft = `chat:${conversationId}`;
  // This box is only ever drawn in the browser, so it can start with the draft: nothing typed early is overwritten later.
  const [text, setText] = useState(() => readDraft(myId, draft) ?? '');
  const files = useAttached(key);
  const [over, setOver] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const write = (v: string) => { setText(v); if (v) writeDraft(myId, draft, v); else dropDraft(myId, draft); };
  // A suggestion goes below what the person was writing. It never takes its place.
  const inserted = useRef<Insert | null>(null);
  useEffect(() => {
    if (!insert || inserted.current === insert) return;
    inserted.current = insert;
    if (insert.text) write(text.trim() ? `${text.trimEnd()}\n${insert.text}` : insert.text);
    if (insert.files?.length) attached.change(key, (x) => [...x, ...insert.files!].slice(0, MAX_FILES_PER_MESSAGE));
    area.current?.focus();
  });
  useEffect(() => { if (replyTo) area.current?.focus(); }, [replyTo]);
  // Grows with the text. Empty means one line, whatever the browser measured before the styles arrived.
  useLayoutEffect(() => { const el = area.current; if (el) { el.style.height = ''; if (text) el.style.height = `${Math.min(el.scrollHeight, 200)}px`; } }, [text]);

  // Say "typing" at most every few seconds, and stop once it goes quiet.
  const typing = useRef({ sent: 0, stop: undefined as ReturnType<typeof setTimeout> | undefined });
  const say = useCallback((on: boolean) => {
    const s = typing.current;
    clearTimeout(s.stop);
    if (on) { s.stop = setTimeout(() => say(false), 4000); if (Date.now() - s.sent < 2500) return; s.sent = Date.now(); }
    else { if (!s.sent) return; s.sent = 0; }
    socket?.volatile.emit('conversation:typing', { conversationId, typing: on });
  }, [socket, conversationId]);
  useEffect(() => () => say(false), [say]);

  const add = (list: FileList | File[] | null) => {
    const picked = [...(list ?? [])];
    const room = MAX_FILES_PER_MESSAGE - attached.of(key).length;
    if (picked.length > room) toast.fail(t('tooMany', { count: MAX_FILES_PER_MESSAGE }));
    const added = picked.slice(0, room).map((f) => attach(f, (file) => uploadTo(`/conversations/${conversationId}/files`, file)));
    attached.change(key, (x) => [...x, ...added]);
    for (const a of added) {
      a.upload!().then(
        (view) => attached.change(key, (x) => x.map((d) => (d.key === a.key ? { ...d, view } : d))),
        // Once the message is sent off, its file is no longer here and the message says what went wrong.
        (e) => { if (attached.of(key).some((d) => d.key === a.key)) { attached.change(key, (x) => x.filter((d) => d.key !== a.key)); toast.fail(e); } },
      );
    }
  };
  const ready = (text.trim() || files.length > 0) && text.length <= MAX_MESSAGE_LENGTH;
  const send = () => {
    if (!ready) return;
    // The message shows at once in the thread, with its own state and retry, and waits there for its files. So the box can clear right away.
    onSend({ text: text.trim() || undefined, replyToId: replyTo?.id }, files).catch(toast.fail);
    write(''); attached.change(key, () => []); onCancelReply(); say(false);
    area.current?.focus();
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter also confirms a word in a Chinese keyboard: never send in the middle of that.
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229 && !matchMedia('(pointer: coarse)').matches) { e.preventDefault(); send(); }
    if (e.key === 'Escape' && replyTo) onCancelReply();
  };
  const onPaste = (e: ClipboardEvent) => { if (e.clipboardData.files.length) { e.preventDefault(); add(e.clipboardData.files); } };

  return (
    <div className="border-t bg-white px-3 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-6" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); add(e.dataTransfer.files); }}>
      <div className="mx-auto max-w-3xl">
        {replyTo && <div className="mb-2 flex items-start gap-2 border-l-2 border-navy pl-3 text-sm"><p className="min-w-0 flex-1"><span className="block text-xs font-medium text-steel">{t('replyingTo', { name: replyTo.sender?.name ?? '' })}</span><span className="line-clamp-1">{replyTo.translations[locale]?.text ?? replyTo.text}</span></p><IconButton label={t('cancelReply')} className="size-9" onClick={onCancelReply}><X className="size-4" /></IconButton></div>}
        {files.length > 0 && <ul className="mb-2 flex flex-wrap gap-2">{files.map((f) => <li key={f.key} className="flex h-11 max-w-60 items-center gap-2 rounded-md border bg-mist pl-2 text-sm">{!f.view ? <LoaderCircle className="size-4 animate-spin" aria-label={t('uploading')} /> : f.view.mime.startsWith('image/') ? <span className="relative shrink-0"><img src={f.view.url} alt="" className="size-8 rounded-sm object-cover" />{f.view.isAi && <AiMark />}</span> : <FileText className="size-4 text-navy" aria-hidden />}<span className="truncate">{f.name}</span><IconButton label={t('removeFile', { name: f.name })} className="size-9" onClick={() => attached.change(key, (x) => x.filter((d) => d.key !== f.key))}><X className="size-4" /></IconButton></li>)}</ul>}
        <div className={`flex items-end gap-1 rounded-lg border p-1 focus-within:border-navy focus-within:outline-2 focus-within:outline-navy ${over ? 'border-navy bg-navy-tint' : 'border-line-strong'}`}>
          <IconButton label={t('attach')} onClick={() => picker.current?.click()}><Paperclip className="size-5" /></IconButton>
          <input ref={picker} type="file" multiple accept={CHAT_FILE_ACCEPT} hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
          <textarea ref={area} value={text} rows={1} aria-label={t('label')} placeholder={t('placeholder')} className="h-11 max-h-50 min-w-0 flex-1 resize-none bg-transparent px-1 py-2.5 outline-none placeholder:text-steel" onChange={(e) => { write(e.target.value); say(!!e.target.value.trim()); }} onBlur={() => say(false)} onKeyDown={onKey} onPaste={onPaste} />
          <IconButton label={t('send')} disabled={!ready} className="bg-navy text-white hover:bg-navy-deep disabled:bg-navy-tint disabled:text-steel disabled:opacity-100" onClick={send}><SendHorizontal className="size-5" /></IconButton>
        </div>
        {text.length > MAX_MESSAGE_LENGTH - 500 && <p className={`data mt-1 text-xs ${text.length > MAX_MESSAGE_LENGTH ? 'text-alert' : 'text-steel'}`}>{t('length', { count: text.length, max: MAX_MESSAGE_LENGTH })}</p>}
      </div>
    </div>
  );
}
