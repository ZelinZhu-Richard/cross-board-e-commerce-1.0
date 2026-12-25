import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { CartService } from './cart.service.js';
import { CheckoutService } from './checkout.service.js';
import { ORDER_TRANSLATE_QUEUE, OrderTranslateWorker, OrderTranslator } from './order-translator.js';
import { BuyingController, OrdersController } from './orders.controllers.js';
import { OrdersService } from './orders.service.js';
import { OverviewService } from './overview.service.js';

@Module({
  imports: [BullModule.registerQueue({ name: ORDER_TRANSLATE_QUEUE })],
  controllers: [BuyingController, OrdersController],
  providers: [CartService, CheckoutService, OrdersService, OverviewService, OrderTranslator, OrderTranslateWorker],
  exports: [CartService, OrdersService],
})
export class OrdersModule {}
