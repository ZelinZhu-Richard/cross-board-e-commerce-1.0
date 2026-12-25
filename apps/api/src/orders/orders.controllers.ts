import { Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { advanceStageSchema, cancelOrderSchema, cartAddSchema, cartUpdateSchema, checkoutSchema, orderAddressSchema, orderDesignSchema, paySchema } from '@zelo/shared';
import { z } from 'zod';
import { Me, Only, type Actor, type OrgActor } from '../auth/session.js';
import { OrgGuard } from '../chat/chat.controller.js';
import { ZBody, ZQuery } from '../core/validate.js';
import { CartService } from './cart.service.js';
import { CheckoutService } from './checkout.service.js';
import { OrdersService } from './orders.service.js';
import { OverviewService } from './overview.service.js';

const listQuery = z.object({
  side: z.enum(['buying', 'selling']).optional(),
  status: z.enum(['AWAITING_PAYMENT', 'IN_PROGRESS', 'SHIPPED', 'DELIVERED', 'CANCELLED']).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

/** Buying is for buyer companies: a supplier account gets 403 on every route here. */
@Controller()
@Only('BUYER')
export class BuyingController {
  constructor(private readonly cart: CartService, private readonly checkouts: CheckoutService, private readonly overviews: OverviewService) {}
  @Get('cart') view(@Me() actor: OrgActor) { return this.cart.view(actor); }
  @Post('cart') add(@Me() actor: OrgActor, @ZBody(cartAddSchema) body: z.output<typeof cartAddSchema>) { return this.cart.add(actor, body); }
  @Patch('cart/:itemId') quantity(@Me() actor: OrgActor, @Param('itemId') id: string, @ZBody(cartUpdateSchema) body: z.output<typeof cartUpdateSchema>) { return this.cart.setQuantity(actor, id, body.quantity); }
  @Delete('cart/:itemId') remove(@Me() actor: OrgActor, @Param('itemId') id: string) { return this.cart.remove(actor, id); }
  @Post('checkout') checkout(@Me() actor: OrgActor, @ZBody(checkoutSchema) body: z.output<typeof checkoutSchema>) { return this.checkouts.checkout(actor, body); }
  @Get('buying/overview') overview(@Me() actor: OrgActor) { return this.overviews.buyer(actor); }
}

@Controller('orders')
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}
  // Reading is also open to administrators, who may have no company.
  @Get() list(@Me() actor: Actor, @ZQuery(listQuery) q: z.output<typeof listQuery>) { return this.orders.list(actor, q); }
  @Get(':id') detail(@Me() actor: Actor, @Param('id') id: string) { return this.orders.detail(actor, id); }

  @Post(':id/pay') @UseGuards(OrgGuard)
  pay(@Me() actor: OrgActor, @Param('id') id: string, @ZBody(paySchema) body: z.output<typeof paySchema>) { return this.orders.pay(actor, id, body); }
  @Post(':id/stage') @UseGuards(OrgGuard)
  stage(@Me() actor: OrgActor, @Param('id') id: string, @ZBody(advanceStageSchema) body: z.output<typeof advanceStageSchema>) { return this.orders.advance(actor, id, body); }
  @Post(':id/cancel') @UseGuards(OrgGuard)
  cancel(@Me() actor: OrgActor, @Param('id') id: string, @ZBody(cancelOrderSchema) body: z.output<typeof cancelOrderSchema>) { return this.orders.cancel(actor, id, body.reason); }
  @Post(':id/address') @UseGuards(OrgGuard)
  address(@Me() actor: OrgActor, @Param('id') id: string, @ZBody(orderAddressSchema) body: z.output<typeof orderAddressSchema>) { return this.orders.setAddress(actor, id, body.address); }
  @Post(':id/designs') @UseGuards(OrgGuard)
  design(@Me() actor: OrgActor, @Param('id') id: string, @ZBody(orderDesignSchema) body: z.output<typeof orderDesignSchema>) { return this.orders.addDesign(actor, id, body.versionId); }
  @Post(':id/reorder') @UseGuards(OrgGuard)
  reorder(@Me() actor: OrgActor, @Param('id') id: string) { return this.orders.reorder(actor, id); }
}
