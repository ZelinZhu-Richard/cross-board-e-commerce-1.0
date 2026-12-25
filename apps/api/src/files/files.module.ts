import { applyDecorators, Controller, Get, Global, Module, Param, Post, Query, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { MAX_FILE_BYTES, type UploadedFile as UploadedFileView } from '@zelo/shared';
import type { Request, Response } from 'express';
import { memoryStorage } from 'multer';
import { Me, Only, Public, type Actor, type OrgActor } from '../auth/session.js';
import { AppError } from '../core/errors.js';
import { Key } from '../core/key.pipe.js';
import { FilesService, fileView } from './files.service.js';
import { UploadGuard, UploadPlaces } from './upload.guard.js';

/**
 * multipart field "file", kept in memory because every file is checked before it is stored. The guard sets how many may be there at once.
 * It needs a company account. Guards given here run after it and still before the body is read.
 */
export const OneFile = (...guards: Parameters<typeof UseGuards>) =>
  applyDecorators(UseGuards(UploadGuard, ...guards), UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_FILE_BYTES, files: 1 }, defParamCharset: 'utf8' })));

@Controller('files')
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Post()
  @Only('SUPPLIER')
  @OneFile()
  async upload(@Me() actor: OrgActor, @Query('purpose') purpose: string, @UploadedFile() file?: Express.Multer.File): Promise<UploadedFileView> {
    if (purpose !== 'PRODUCT' && purpose !== 'STOREFRONT') throw new AppError('VALIDATION', 'Unknown purpose');
    if (!file) throw new AppError('VALIDATION', 'Attach a file');
    return fileView(await this.files.save({ data: file.buffer, name: file.originalname, purpose, uploaderId: actor.userId, orgId: actor.org.id }));
  }

  @Get(':id')
  @Public()
  async get(@Me() actor: Actor | null, @Param('id', Key) id: string, @Req() req: Request, @Res() res: Response) {
    const { file, open } = await this.files.getForReader(id, actor);
    // A file never changes, so its id says whether the browser's copy is good. Whether this person may still see it is asked every time:
    // a private picture must not outlive the session, and a public one that is taken down must be gone within minutes.
    res.set({ ETag: `"${file.id}"`, 'Cache-Control': open ? 'public, max-age=600' : 'private, no-cache' });
    if (req.fresh) { res.status(304).end(); return; }
    res.set({
      'Content-Type': file.mime === 'text/plain' ? 'text/plain; charset=utf-8' : file.mime,
      'Content-Length': String(file.size),
      'Content-Disposition': `${file.mime.startsWith('image/') ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      'Content-Security-Policy': "default-src 'none'; sandbox",
    });
    const stream = this.files.stream(file);
    stream.on('error', () => { if (!res.headersSent) { res.removeHeader('Content-Length'); res.status(404).json({ code: 'NOT_FOUND', message: 'File is missing' }); } else res.destroy(); });
    stream.pipe(res);
  }
}

@Global()
@Module({ controllers: [FilesController], providers: [FilesService, UploadGuard, UploadPlaces], exports: [FilesService, UploadGuard, UploadPlaces] })
export class FilesModule {}
