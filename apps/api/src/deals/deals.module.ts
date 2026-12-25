import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { DEAL_TRANSLATE_QUEUE, DealTranslateWorker, DealTranslator } from './deal-translator.js';
import { DealsController, RfqsController } from './deals.controller.js';
import { QuoteService } from './quote.service.js';
import { RfqService } from './rfq.service.js';
import { SpecService } from './spec.service.js';

@Module({
  imports: [BullModule.registerQueue({ name: DEAL_TRANSLATE_QUEUE })],
  controllers: [DealsController, RfqsController],
  providers: [SpecService, QuoteService, RfqService, DealTranslator, DealTranslateWorker],
  exports: [SpecService, QuoteService, RfqService, DealTranslator],
})
export class DealsModule {}
