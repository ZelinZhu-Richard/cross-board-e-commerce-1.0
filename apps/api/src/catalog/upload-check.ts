import { AppError } from '../core/errors.js';
import type { PrismaService } from '../core/prisma.js';
import type { FilePurpose } from '../generated/prisma/client.js';

/**
 * Uploaded pictures must be this company's own public files, so nobody can publish a link to a private
 * design or to someone else's picture. Returns the addresses of the ones made by AI, which stay labelled.
 */
export async function checkImages(prisma: PrismaService, orgId: string, images: { url: string; field: string }[], purposes: FilePurpose[]): Promise<Set<string>> {
  const fields: Record<string, string> = {};
  const uploads: { id: string; url: string; field: string }[] = [];
  for (const { url, field } of images) {
    if (url.startsWith('/api/files/')) uploads.push({ id: url.slice('/api/files/'.length), url, field });
    else if (!URL.canParse(url)) fields[field] = 'Not a valid address';
  }
  const files = uploads.length ? await prisma.fileAsset.findMany({ where: { id: { in: uploads.map((u) => u.id) }, orgId, purpose: { in: purposes } }, select: { id: true, isAi: true } }) : [];
  const own = new Map(files.map((f) => [f.id, f]));
  for (const u of uploads) if (!own.has(u.id)) fields[u.field] = 'Upload this picture first';
  if (Object.keys(fields).length) throw new AppError('VALIDATION', 'Some pictures cannot be used', fields);
  return new Set(uploads.filter((u) => own.get(u.id)!.isAi).map((u) => u.url));
}
