/**
 * The files a chat accepts. One list for the picker, the server's check and the Help page,
 * so a person is never offered a type that is then refused, or kept from one that would work.
 * The server decides by the bytes (`mimes`); `extensions` is what the picker and people go by.
 */
export const ACCEPTED_CHAT_FILES = [
  { kind: 'picture', extensions: ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif'], mimes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'] },
  { kind: 'pdf', extensions: ['.pdf'], mimes: ['application/pdf'] },
  { kind: 'word', extensions: ['.docx'], mimes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'] },
  { kind: 'excel', extensions: ['.xlsx'], mimes: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'] },
  { kind: 'powerpoint', extensions: ['.pptx'], mimes: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'] },
  { kind: 'text', extensions: ['.txt', '.csv'], mimes: ['text/plain', 'text/csv'] },
] as const;
export type ChatFileKind = (typeof ACCEPTED_CHAT_FILES)[number]['kind'];
type Kind = (typeof ACCEPTED_CHAT_FILES)[number];

const accept = (kinds: readonly Kind[]) => kinds.flatMap((k) => [...k.mimes, ...k.extensions]).join(',');
/** For `<input type="file" accept>` in a chat. */
export const CHAT_FILE_ACCEPT = accept(ACCEPTED_CHAT_FILES);
/** The same for product and storefront pictures. */
export const PICTURE_ACCEPT = accept(ACCEPTED_CHAT_FILES.filter((k) => k.kind === 'picture'));

/** Largest single file, in bytes. */
export const MAX_FILE_BYTES = 15 * 1024 * 1024;
