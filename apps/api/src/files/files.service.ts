import { createReadStream } from 'node:fs';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import type { FileView } from '@zelo/shared';
import { fileTypeFromBuffer } from 'file-type';
import sharp from 'sharp';
import type { Actor } from '../auth/session.js';
import { ENV, type Env } from '../core/env.js';
import { AppError, notFound } from '../core/errors.js';
import { secretToken } from '../core/ids.js';
import { PrismaService } from '../core/prisma.js';
import type { FileAsset, FilePurpose } from '../generated/prisma/client.js';

export const MAX_FILE_BYTES = 15 * 1024 * 1024;
const IMAGES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);
const DOCUMENTS = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

export const fileView = (f: FileAsset): FileView => ({ id: f.id, url: `/api/files/${f.id}`, name: f.name, mime: f.mime, size: f.size, width: f.width, height: f.height, isAi: f.isAi });

@Injectable()
export class FilesService {
  constructor(private readonly prisma: PrismaService, @Inject(ENV) private readonly env: Env) {}
  private pathOf(key: string) { return path.join(this.env.STORAGE_DIR, key.slice(0, 2), key); }

  /**
   * Check and store a file. The type comes from the bytes, never from the name or the browser.
   * Pictures are re-encoded, which removes location data and anything hidden inside them.
   */
  async save(input: { data: Buffer; name: string; purpose: FilePurpose; uploaderId?: string; orgId?: string; conversationId?: string; isAi?: boolean }): Promise<FileAsset> {
    if (!input.data.length) throw new AppError('VALIDATION', 'The file is empty');
    if (input.data.length > MAX_FILE_BYTES) throw new AppError('FILE_TOO_LARGE');
    let { data } = input;
    let mime = (await fileTypeFromBuffer(data))?.mime as string | undefined;
    let width: number | null = null;
    let height: number | null = null;
    if (mime && IMAGES.has(mime)) {
      try {
        const out = await sharp(data, { limitInputPixels: 50_000_000 }).rotate().resize(2400, 2400, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 88 }).toBuffer({ resolveWithObject: true });
        data = out.data; mime = 'image/webp'; width = out.info.width; height = out.info.height;
      } catch { throw new AppError('FILE_TYPE', 'The picture could not be read'); }
    } else if (!mime && /\.(txt|csv)$/i.test(input.name) && !data.includes(0)) {
      mime = 'text/plain';
    } else if (!mime || !DOCUMENTS.has(mime) || input.purpose !== 'CHAT') {
      throw new AppError('FILE_TYPE');
    }
    const key = secretToken();
    const target = this.pathOf(key);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(`${target}.tmp`, data);
    await rename(`${target}.tmp`, target);
    const name = path.basename(input.name.replace(/[\u0000-\u001f\\/]/g, '_')).slice(0, 180) || 'file';
    try {
      return await this.prisma.fileAsset.create({ data: { purpose: input.purpose, storageKey: key, name, mime, size: data.length, width, height, isAi: input.isAi ?? false, uploaderId: input.uploaderId, orgId: input.orgId, conversationId: input.conversationId } });
    } catch (e) { await rm(target, { force: true }); throw e; }
  }

  read(file: FileAsset) { return readFile(this.pathOf(file.storageKey)); }
  stream(file: FileAsset) { return createReadStream(this.pathOf(file.storageKey)); }

  /** Product and storefront pictures are public. Everything else belongs to the two companies in its conversation. */
  async getForReader(id: string, actor: Actor | null): Promise<FileAsset> {
    const file = await this.prisma.fileAsset.findUnique({ where: { id }, include: { conversation: { select: { buyerOrgId: true, supplierOrgId: true } } } });
    if (!file) throw notFound();
    if (file.purpose === 'PRODUCT' || file.purpose === 'STOREFRONT') return file;
    const orgId = actor?.org?.id;
    // Answer "not found", not "forbidden": outsiders should not learn that a file exists.
    if (!orgId || !file.conversation || (file.conversation.buyerOrgId !== orgId && file.conversation.supplierOrgId !== orgId)) throw notFound();
    return file;
  }
}
