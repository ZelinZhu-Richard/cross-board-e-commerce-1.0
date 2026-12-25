import { Controller, Get, Global, Module, Param, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { UploadedFile as UploadedFileView } from '@zelo/shared';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { Me, Only, Public, type Actor, type OrgActor } from '../auth/session.js';
import { AppError } from '../core/errors.js';
import { RedisService } from '../core/redis.js';
import { FilesService, fileView, MAX_FILE_BYTES } from './files.service.js';

/** multipart field "file", kept in memory because every file is checked before it is stored. */
export const OneFile = () => UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: MAX_FILE_BYTES, files: 1 }, defParamCharset: 'utf8' }));

@Controller('files')
export class FilesController {
  constructor(private readonly files: FilesService, private readonly redis: RedisService) {}

  @Post()
  @Only('SUPPLIER')
  @OneFile()
  async upload(@Me() actor: OrgActor, @Query('purpose') purpose: string, @UploadedFile() file?: Express.Multer.File): Promise<UploadedFileView> {
    if (purpose !== 'PRODUCT' && purpose !== 'STOREFRONT') throw new AppError('VALIDATION', 'Unknown purpose');
    if (!file) throw new AppError('VALIDATION', 'Attach a file');
    await this.redis.limit('upload', actor.userId, 60, 600);
    return fileView(await this.files.save({ data: file.buffer, name: file.originalname, purpose, uploaderId: actor.userId, orgId: actor.org.id }));
  }

  @Get(':id')
  @Public()
  async get(@Me() actor: Actor | null, @Param('id') id: string, @Res() res: Response) {
    const file = await this.files.getForReader(id, actor);
    const open = file.purpose === 'PRODUCT' || file.purpose === 'STOREFRONT';
    res.set({
      'Content-Type': file.mime === 'text/plain' ? 'text/plain; charset=utf-8' : file.mime,
      'Content-Length': String(file.size),
      'Content-Disposition': `${file.mime.startsWith('image/') ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      'Cache-Control': open ? 'public, max-age=31536000, immutable' : 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    });
    const stream = this.files.stream(file);
    stream.on('error', () => { if (!res.headersSent) { res.removeHeader('Content-Length'); res.status(404).json({ code: 'NOT_FOUND', message: 'File is missing' }); } else res.destroy(); });
    stream.pipe(res);
  }
}

@Global()
@Module({ controllers: [FilesController], providers: [FilesService], exports: [FilesService] })
export class FilesModule {}
