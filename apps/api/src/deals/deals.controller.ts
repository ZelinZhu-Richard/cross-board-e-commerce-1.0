import { Controller, Get, Param, Post, Put, UseGuards } from '@nestjs/common';
import { acceptQuoteSchema, quoteBodySchema, quoteDecisionSchema, quoteRevisionSchema, rfqSchema, saveSpecSchema } from '@zelo/shared';
import type { z } from 'zod';
import { Me, Only, type OrgActor } from '../auth/session.js';
import { Key } from '../core/key.pipe.js';
import { OrgGuard } from '../chat/chat.controller.js';
import { ZBody } from '../core/validate.js';
import { QuoteService } from './quote.service.js';
import { RfqService } from './rfq.service.js';
import { SpecService } from './spec.service.js';

type Decision = z.output<typeof quoteDecisionSchema>;

@Controller()
@UseGuards(OrgGuard)
export class DealsController {
  constructor(private readonly specs: SpecService, private readonly quotes: QuoteService) {}

  @Put('conversations/:id/spec')
  saveSpec(@Me() actor: OrgActor, @Param('id', Key) id: string, @ZBody(saveSpecSchema) body: z.output<typeof saveSpecSchema>) { return this.specs.save(actor, id, body); }
  @Get('conversations/:id/spec/history')
  specHistory(@Me() actor: OrgActor, @Param('id', Key) id: string) { return this.specs.history(actor, id); }

  @Post('conversations/:id/quotes')
  quote(@Me() actor: OrgActor, @Param('id', Key) id: string, @ZBody(quoteBodySchema) body: z.output<typeof quoteBodySchema>) { return this.quotes.create(actor, id, body); }
  @Post('quotes/:id/revisions')
  revise(@Me() actor: OrgActor, @Param('id', Key) id: string, @ZBody(quoteRevisionSchema) body: z.output<typeof quoteRevisionSchema>) { return this.quotes.revise(actor, id, body); }
  @Post('quotes/:id/accept')
  accept(@Me() actor: OrgActor, @Param('id', Key) id: string, @ZBody(acceptQuoteSchema) body: z.output<typeof acceptQuoteSchema>) { return this.quotes.accept(actor, id, body.version, body.specVersion); }
  @Post('quotes/:id/decline')
  decline(@Me() actor: OrgActor, @Param('id', Key) id: string, @ZBody(quoteDecisionSchema) body: Decision) { return this.quotes.decline(actor, id, body.version); }
  @Post('quotes/:id/withdraw')
  withdraw(@Me() actor: OrgActor, @Param('id', Key) id: string, @ZBody(quoteDecisionSchema) body: Decision) { return this.quotes.withdraw(actor, id, body.version); }
}

@Controller('rfqs')
@Only('BUYER')
export class RfqsController {
  constructor(private readonly rfqs: RfqService) {}
  @Get()
  list(@Me() actor: OrgActor) { return this.rfqs.list(actor); }
  @Post()
  create(@Me() actor: OrgActor, @ZBody(rfqSchema) body: z.output<typeof rfqSchema>) { return this.rfqs.create(actor, body); }
  @Get(':id')
  detail(@Me() actor: OrgActor, @Param('id', Key) id: string) { return this.rfqs.detail(actor, id); }
  @Post(':id/close')
  close(@Me() actor: OrgActor, @Param('id', Key) id: string) { return this.rfqs.close(actor, id); }
}
