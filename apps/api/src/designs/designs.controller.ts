import { Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { newDesignSchema, newDesignVersionSchema } from '@zelo/shared';
import type { z } from 'zod';
import { Me, type OrgActor } from '../auth/session.js';
import { Key } from '../catalog/key.pipe.js';
import { OrgGuard } from '../chat/chat.controller.js';
import { ZBody } from '../core/validate.js';
import { DesignsService } from './designs.service.js';

@Controller()
@UseGuards(OrgGuard)
export class DesignsController {
  constructor(private readonly designs: DesignsService) {}

  @Get('designs')
  list(@Me() actor: OrgActor) { return this.designs.list(actor); }
  @Post('conversations/:id/designs')
  create(@Me() actor: OrgActor, @Param('id', Key) id: string, @ZBody(newDesignSchema) body: z.output<typeof newDesignSchema>) { return this.designs.create(actor, id, body); }
  @Post('designs/:id/versions')
  revise(@Me() actor: OrgActor, @Param('id', Key) id: string, @ZBody(newDesignVersionSchema) body: z.output<typeof newDesignVersionSchema>) { return this.designs.revise(actor, id, body); }
  @Post('design-versions/:id/approve')
  approve(@Me() actor: OrgActor, @Param('id', Key) id: string) { return this.designs.approve(actor, id); }
  @Delete('design-versions/:id/approve')
  withdraw(@Me() actor: OrgActor, @Param('id', Key) id: string) { return this.designs.withdraw(actor, id); }
  @Post('design-versions/:id/retry')
  retry(@Me() actor: OrgActor, @Param('id', Key) id: string) { return this.designs.retry(actor, id); }
}
