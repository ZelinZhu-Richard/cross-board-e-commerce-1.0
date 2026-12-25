import { Controller, Get, Param, Patch, Post, Put, UsePipes } from '@nestjs/common';
import { listingAssistSchema, productInputSchema, productStatusSchema, stockSchema, storefrontInputSchema, verificationSchema } from '@zelo/shared';
import { z } from 'zod';
import { Me, Only, type OrgActor } from '../auth/session.js';
import { Storable } from '../core/storable.js';
import { ZBody, ZQuery } from '../core/validate.js';
import { Key } from '../core/key.pipe.js';
import { ListingAssistService } from './listing-assist.service.js';
import { ManageProductService } from './manage-products.service.js';
import { ManageStorefrontService } from './manage-storefront.service.js';
import { OverviewService } from './overview.service.js';

const listQuery = z.object({ status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED', 'BLOCKED']).optional(), q: z.string().trim().max(100).optional(), page: z.coerce.number().int().min(1).max(500).default(1) });

/** Every role may work on products. The storefront and verification are for the owner and managers. */
@Controller('manage')
@UsePipes(Storable)
@Only('SUPPLIER')
export class ManageController {
  constructor(private readonly products: ManageProductService, private readonly storefronts: ManageStorefrontService, private readonly assistant: ListingAssistService, private readonly overviews: OverviewService) {}

  @Get('products') list(@Me() actor: OrgActor, @ZQuery(listQuery) q: z.output<typeof listQuery>) { return this.products.list(actor, q); }
  @Post('products') create(@Me() actor: OrgActor, @ZBody(productInputSchema) body: z.output<typeof productInputSchema>) { return this.products.create(actor, body); }
  @Post('products/assist') assist(@Me() actor: OrgActor, @ZBody(listingAssistSchema) body: z.output<typeof listingAssistSchema>) { return this.assistant.draft(actor, body); }
  @Get('products/:id') get(@Me() actor: OrgActor, @Param('id', Key) id: string) { return this.products.get(actor, id); }
  @Put('products/:id') update(@Me() actor: OrgActor, @Param('id', Key) id: string, @ZBody(productInputSchema) body: z.output<typeof productInputSchema>) { return this.products.update(actor, id, body); }
  @Post('products/:id/status') status(@Me() actor: OrgActor, @Param('id', Key) id: string, @ZBody(productStatusSchema) body: z.output<typeof productStatusSchema>) { return this.products.setStatus(actor, id, body.status); }
  @Patch('variants/:id') stock(@Me() actor: OrgActor, @Param('id', Key) id: string, @ZBody(stockSchema) body: z.output<typeof stockSchema>) { return this.products.setStock(actor, id, body.stock); }

  @Get('storefront') storefront(@Me() actor: OrgActor) { return this.storefronts.get(actor); }
  @Put('storefront') saveStorefront(@Me() actor: OrgActor, @ZBody(storefrontInputSchema) body: z.output<typeof storefrontInputSchema>) { return this.storefronts.update(actor, body); }
  @Post('verification') verify(@Me() actor: OrgActor, @ZBody(verificationSchema) body: z.output<typeof verificationSchema>) { return this.storefronts.verify(actor, body.licenseNumber); }
  @Get('overview') overview(@Me() actor: OrgActor) { return this.overviews.supplier(actor); }
}
