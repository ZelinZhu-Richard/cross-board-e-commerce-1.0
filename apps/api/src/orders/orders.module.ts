import { Module } from '@nestjs/common';
import { CartService } from './cart.service.js';
import { CheckoutService } from './checkout.service.js';
import { BuyingController, OrdersController } from './orders.controllers.js';
import { OrdersService } from './orders.service.js';
import { OverviewService } from './overview.service.js';

@Module({
  controllers: [BuyingController, OrdersController],
  providers: [CartService, CheckoutService, OrdersService, OverviewService],
  exports: [CartService, OrdersService],
})
export class OrdersModule {}
