import { Key } from '../core/key.pipe.js';
import { Controller, Get, Injectable, Param, Patch, Post, Put, UploadedFile, UseGuards, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { correctTranslationSchema, readSchema, sendMessageSchema, startConversationSchema, translateSchema, updateConversationSchema, type UploadedFile as UploadedFileView } from '@zelo/shared';
import { z } from 'zod';
import { Me, requireOrg, type Actor, type OrgActor } from '../auth/session.js';
import { AppError } from '../core/errors.js';
import { ZBody, ZQuery } from '../core/validate.js';
import { OneFile } from '../files/files.module.js';
import { FilesService, fileView } from '../files/files.service.js';
import { AccessService } from './access.js';
import { ChatService } from './chat.service.js';

/** For controllers where every route needs a company account of either type. */
@Injectable()
export class OrgGuard implements CanActivate {
  canActivate(ctx: ExecutionContext) { requireOrg(ctx.switchToHttp().getRequest<{ actor: Actor }>().actor); return true; }
}

/** The access check as a guard, for uploads: it has to come before the file is read. */
@Injectable()
export class ConversationGuard implements CanActivate {
  constructor(private readonly access: AccessService) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<{ actor: Actor; params: { id: string } }>();
    await this.access.require(requireOrg(req.actor), new Key().transform(req.params.id));
    return true;
  }
}

const listQuery = z.object({ archived: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'), q: z.string().trim().max(100).optional() });
/** Sequence numbers are 32-bit in the database. */
const seq = z.coerce.number().int().min(0).max(2_147_483_647).optional();
const pageQuery = z.object({ before: seq, after: seq, limit: z.coerce.number().int().min(1).max(100).default(50),
  /** Exactly these messages. A long list is an error, so that nobody takes a part for the whole. */
  ids: z.string().max(100 * 65).transform((v) => [...new Set(v.split(',').filter(Boolean))]).pipe(z.array(z.string().regex(/^[\w-]{1,64}$/)).min(1).max(100)).optional(),
}).refine((q) => !q.ids || (q.before === undefined && q.after === undefined), { path: ['ids'], message: 'Ask for ids alone' });
const searchQuery = z.object({ q: z.string().trim().min(1).max(100), conversationId: z.string().max(64).optional() });

@Controller()
@UseGuards(OrgGuard)
export class ChatController {
  constructor(private readonly chat: ChatService, private readonly files: FilesService) {}

  @Get('conversations')
  list(@Me() actor: OrgActor, @ZQuery(listQuery) q: z.output<typeof listQuery>) { return this.chat.list(actor, q); }
  @Post('conversations')
  start(@Me() actor: OrgActor, @ZBody(startConversationSchema) body: z.output<typeof startConversationSchema>) { return this.chat.start(actor, body); }
  @Get('conversations/:id')
  detail(@Me() actor: OrgActor, @Param('id', Key) id: string) { return this.chat.detail(actor, id); }
  @Patch('conversations/:id')
  update(@Me() actor: OrgActor, @Param('id', Key) id: string, @ZBody(updateConversationSchema) body: z.output<typeof updateConversationSchema>) { return this.chat.update(actor, id, body); }
  @Get('conversations/:id/messages')
  page(@Me() actor: OrgActor, @Param('id', Key) id: string, @ZQuery(pageQuery) q: z.output<typeof pageQuery>) { return this.chat.page(actor, id, q); }
  @Post('conversations/:id/messages')
  send(@Me() actor: OrgActor, @Param('id', Key) id: string, @ZBody(sendMessageSchema) body: z.output<typeof sendMessageSchema>) { return this.chat.send(actor, id, body); }
  @Post('conversations/:id/read')
  read(@Me() actor: OrgActor, @Param('id', Key) id: string, @ZBody(readSchema) body: { seq: number }) { return this.chat.markRead(actor, id, body.seq); }

  @Post('conversations/:id/files')
  @OneFile(ConversationGuard)
  async upload(@Me() actor: OrgActor, @Param('id', Key) id: string, @UploadedFile() file?: Express.Multer.File): Promise<UploadedFileView> {
    if (!file) throw new AppError('VALIDATION', 'Attach a file');
    return fileView(await this.files.save({ data: file.buffer, name: file.originalname, purpose: 'CHAT', uploaderId: actor.userId, orgId: actor.org.id, conversationId: id }));
  }

  @Get('messages/search')
  search(@Me() actor: OrgActor, @ZQuery(searchQuery) q: z.output<typeof searchQuery>) { return this.chat.search(actor, q.q, q.conversationId); }
  @Post('messages/:id/translate')
  translate(@Me() actor: OrgActor, @Param('id', Key) id: string, @ZBody(translateSchema) body: z.output<typeof translateSchema>) { return this.chat.retranslate(actor, id, body.locale); }
  @Put('messages/:id/translation')
  correct(@Me() actor: OrgActor, @Param('id', Key) id: string, @ZBody(correctTranslationSchema) body: z.output<typeof correctTranslationSchema>) { return this.chat.correct(actor, id, body.locale, body.text); }
}
