import { Controller, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { assistSchema } from '@zelo/shared';
import type { z } from 'zod';
import { Me, type OrgActor } from '../auth/session.js';
import { Key } from '../catalog/key.pipe.js';
import { OrgGuard } from '../chat/chat.controller.js';
import { ZBody } from '../core/validate.js';
import { AssistService } from './assist.service.js';

@Controller('conversations/:id/assist')
@UseGuards(OrgGuard)
export class AssistController {
  constructor(private readonly assist: AssistService) {}

  /** 200, not 201: nothing is created. */
  @Post()
  @HttpCode(200)
  run(@Me() actor: OrgActor, @Param('id', Key) id: string, @ZBody(assistSchema) body: z.output<typeof assistSchema>) { return this.assist.run(actor, id, body); }
}
