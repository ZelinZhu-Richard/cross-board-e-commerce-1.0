import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { DESIGN_QUEUE, DesignGenerator, DesignWorker } from './design-generator.js';
import { DesignsController } from './designs.controller.js';
import { DesignsService } from './designs.service.js';

@Module({
  imports: [BullModule.registerQueue({ name: DESIGN_QUEUE })],
  controllers: [DesignsController],
  providers: [DesignsService, DesignGenerator, DesignWorker],
  exports: [DesignsService],
})
export class DesignsModule {}
