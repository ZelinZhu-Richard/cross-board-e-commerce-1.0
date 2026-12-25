import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { AssistModule } from '../assist/assist.module.js';
import { AUTO_PICTURE_QUEUE, AutoPictures, AutoPictureWorker } from './auto-pictures.js';
import { DESIGN_QUEUE, DesignGenerator, DesignWorker } from './design-generator.js';
import { DesignsController } from './designs.controller.js';
import { DesignsService } from './designs.service.js';

@Module({
  imports: [AssistModule, BullModule.registerQueue({ name: DESIGN_QUEUE }, { name: AUTO_PICTURE_QUEUE })],
  controllers: [DesignsController],
  providers: [DesignsService, DesignGenerator, DesignWorker, AutoPictures, AutoPictureWorker],
  exports: [DesignsService],
})
export class DesignsModule {}
