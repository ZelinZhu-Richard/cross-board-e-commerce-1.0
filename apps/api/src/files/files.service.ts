import { createReadStream } from 'node:fs';
import { mkdir, readFile, rename, rm, statfs, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { ACCEPTED_CHAT_FILES, MAX_FILE_BYTES, type FileView } from '@zelo/shared';
import { fileTypeFromBuffer } from 'file-type';
import sharp from 'sharp';
import type { Actor } from '../auth/session.js';
import { ENV, type Env } from '../core/env.js';
import { AppError, notFound } from '../core/errors.js';
import { secretToken } from '../core/ids.js';
import { PrismaService, type Tx } from '../core/prisma.js';
import type { FileAsset, FilePurpose } from '../generated/prisma/client.js';

type Kind = (typeof ACCEPTED_CHAT_FILES)[number];
const of = (keep: (k: Kind) => boolean) => ACCEPTED_CHAT_FILES.filter(keep);
const IMAGES = new Set<string>(of((k) => k.kind === 'picture').flatMap((k) => k.mimes));
/** Plain text has no signature in its bytes, so it goes by its name and the absence of NUL. */
const TEXT = of((k) => k.kind === 'text').flatMap((k): readonly string[] => k.extensions);
const DOCUMENTS = new Set<string>(of((k) => k.kind !== 'picture' && k.kind !== 'text').flatMap((k) => k.mimes));
const MB = 1024 * 1024;
const DAY = 86_400_000;
/** A company this young gets the smaller file space: making accounts is free. */
const NEW_COMPANY_MS = 7 * DAY;

export const fileView = (f: FileAsset): FileView => ({ id: f.id, url: `/api/files/${f.id}`, name: f.name, mime: f.mime, size: f.size, width: f.width, height: f.height, isAi: f.isAi });

@Injectable()
export class FilesService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('Files');
  private timer?: NodeJS.Timeout;
  constructor(private readonly prisma: PrismaService, @Inject(ENV) private readonly env: Env) {}
  private pathOf(key: string) { return path.join(this.env.STORAGE_DIR, key.slice(0, 2), key); }

  onApplicationBootstrap() {
    const sweep = () => void this.dropUnattached().catch((e: Error) => this.log.error(`unattached files: ${e.message}`));
    this.timer = setInterval(sweep, 3_600_000);
    this.timer.unref();
    sweep();
  }
  onApplicationShutdown() { clearInterval(this.timer); }

  // ---------------------------------------------------------------- space

  /** Refuses an upload before it is read when it cannot be kept anyway. `save` checks again with the real size. */
  async requireRoom(orgId: string, adding = 1, tx: Tx = this.prisma) {
    await mkdir(this.env.STORAGE_DIR, { recursive: true });
    const disk = await statfs(this.env.STORAGE_DIR);
    if (disk.bavail * disk.bsize < this.env.UPLOAD_MIN_FREE_MB * MB) { this.log.error('Uploads are refused: the disk is nearly full'); throw new AppError('UPLOADS_PAUSED', 'The disk is nearly full'); }
    // Pictures drawn by the assistant have their own limit, the AI budget.
    const org = await tx.organization.findUniqueOrThrow({ where: { id: orgId }, select: { createdAt: true } });
    const used = await tx.fileAsset.aggregate({ where: { orgId, purpose: { not: 'DESIGN' } }, _sum: { size: true } });
    const quota = Date.now() - org.createdAt.getTime() < NEW_COMPANY_MS ? Math.min(this.env.UPLOAD_QUOTA_NEW_MB, this.env.UPLOAD_QUOTA_MB) : this.env.UPLOAD_QUOTA_MB;
    if ((used._sum.size ?? 0) + adding > quota * MB) throw new AppError('STORAGE_FULL', 'The company has used its file space');
  }

  /**
   * Chat files nobody sent within a day. A design keeps its files without a message, so those stay.
   * The row goes first and only while it is still unsent, so a message being sent at this moment keeps its file.
   */
  async dropUnattached(now = new Date()): Promise<number> {
    let dropped = 0;
    for (;;) {
      const gone = await this.prisma.$queryRaw<{ storageKey: string }[]>`
        DELETE FROM "FileAsset" WHERE "messageId" IS NULL AND id IN (
          SELECT f.id FROM "FileAsset" f WHERE f.purpose = 'CHAT' AND f."messageId" IS NULL AND f."createdAt" < ${new Date(now.getTime() - DAY)}
            AND NOT EXISTS (SELECT 1 FROM "DesignVersion" v JOIN "Design" d ON d.id = v."designId" WHERE d."conversationId" = f."conversationId" AND (v."fileId" = f.id OR f.id = ANY(v."referenceFileIds")))
          LIMIT 500) RETURNING "storageKey"`;
      await Promise.all(gone.map((f) => rm(this.pathOf(f.storageKey), { force: true })));
      dropped += gone.length;
      if (gone.length < 500) return dropped;
    }
  }

  // ---------------------------------------------------------------- files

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
    } else if (input.purpose !== 'CHAT') {
      // Product and storefront files are open to everyone: pictures only, not free hosting for anything else.
      throw new AppError('FILE_TYPE');
    } else if (!mime && TEXT.some((ext) => input.name.toLowerCase().endsWith(ext)) && !data.includes(0)) {
      mime = 'text/plain';
    } else if (!mime || !DOCUMENTS.has(mime)) {
      throw new AppError('FILE_TYPE');
    }
    const key = secretToken();
    const target = this.pathOf(key);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(`${target}.tmp`, data);
    await rename(`${target}.tmp`, target);
    const name = path.basename(input.name.replace(/[\u0000-\u001f\\/]/g, '_')).slice(0, 180) || 'file';
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (input.orgId && input.purpose !== 'DESIGN') {
          // One at a time per company, so files arriving together cannot each find the same room.
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`files|${input.orgId}`}, 0))`;
          await this.requireRoom(input.orgId, data.length, tx);
        }
        return tx.fileAsset.create({ data: { purpose: input.purpose, storageKey: key, name, mime, size: data.length, width, height, isAi: input.isAi ?? false, uploaderId: input.uploaderId, orgId: input.orgId, conversationId: input.conversationId } });
      });
    } catch (e) { await rm(target, { force: true }); throw e; }
  }

  read(file: FileAsset) { return readFile(this.pathOf(file.storageKey)); }
  stream(file: FileAsset) { return createReadStream(this.pathOf(file.storageKey)); }

  /**
   * Product and storefront pictures are open to everyone while something on sale or an open shop shows them. After that,
   * and before, they belong to the company, administrators and the companies that already deal with it, whose orders show them.
   * Everything else belongs to the two companies in its conversation.
   */
  async getForReader(id: string, actor: Actor | null): Promise<{ file: FileAsset; open: boolean }> {
    const file = await this.prisma.fileAsset.findUnique({ where: { id }, include: { conversation: { select: { buyerOrgId: true, supplierOrgId: true } } } });
    if (!file) throw notFound();
    const orgId = actor?.org?.id;
    if (file.purpose === 'PRODUCT' || file.purpose === 'STOREFRONT') {
      if (await this.onShow(file)) return { file, open: true };
      if (actor?.isAdmin || (orgId && file.orgId && (orgId === file.orgId || (await this.dealsWith(orgId, file.orgId))))) return { file, open: false };
      throw notFound();
    }
    // Answer "not found", not "forbidden": outsiders should not learn that a file exists.
    if (!orgId || !file.conversation || (file.conversation.buyerOrgId !== orgId && file.conversation.supplierOrgId !== orgId)) throw notFound();
    return { file, open: false };
  }
  private async onShow(file: FileAsset): Promise<boolean> {
    const url = `/api/files/${file.id}`;
    const [row] = await this.prisma.$queryRaw<{ shown: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM "Organization" o LEFT JOIN "SupplierProfile" s ON s."orgId" = o.id WHERE o.id = ${file.orgId} AND o."suspendedAt" IS NULL AND (
        ${url} IN (s."bannerUrl", s."logoUrl") OR ${url} = ANY(s."galleryUrls")
        OR EXISTS (SELECT 1 FROM "ProductImage" i JOIN "Product" p ON p.id = i."productId" WHERE i.url = ${url} AND p."orgId" = o.id AND p.status = 'PUBLISHED'))) AS shown`;
    return row!.shown;
  }
  private async dealsWith(reader: string, owner: string): Promise<boolean> {
    const between = { OR: [{ buyerOrgId: reader, supplierOrgId: owner }, { buyerOrgId: owner, supplierOrgId: reader }] };
    return !!(await this.prisma.conversation.findFirst({ where: between, select: { id: true } })) || !!(await this.prisma.order.findFirst({ where: between, select: { id: true } }));
  }
}
