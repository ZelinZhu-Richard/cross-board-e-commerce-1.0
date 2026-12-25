import { Controller, Delete, Get, Param, Post, Put, Req, UseGuards, UsePipes } from '@nestjs/common';
import { idSchema, interpretSchema, productQuerySchema, reviewSchema, supplierQuerySchema } from '@zelo/shared';
import type { Request } from 'express';
import { z } from 'zod';
import { Me, Public, type Actor, type OrgActor } from '../auth/session.js';
import { OrgGuard } from '../chat/chat.controller.js';
import { Storable } from '../core/storable.js';
import { ZBody, ZQuery } from '../core/validate.js';
import { CategoryService } from './categories.service.js';
import { HomeService } from './home.service.js';
import { InterpretService } from './interpret.service.js';
import { Key } from '../core/key.pipe.js';
import { ProductService } from './products.service.js';
import { ReviewService } from './reviews.service.js';
import { SavedService } from './saved.service.js';
import { SearchService } from './search.service.js';
import { SupplierService } from './suppliers.service.js';

const compareQuery = z.object({ ids: z.string().max(300).default('').transform((v) => [...new Set(v.split(',').map((s) => s.trim()).filter(Boolean))]).pipe(z.array(idSchema.regex(/^[\w-]+$/)).max(4, 'Compare up to 4 products')) });
const pageQuery = z.object({ page: z.coerce.number().int().min(1).max(500).default(1) });

@Controller()
@UsePipes(Storable)
export class CatalogController {
  constructor(
    private readonly categories: CategoryService, private readonly home: HomeService, private readonly search: SearchService, private readonly products: ProductService,
    private readonly suppliers: SupplierService, private readonly reviews: ReviewService, private readonly savedItems: SavedService, private readonly interpreter: InterpretService,
  ) {}

  @Public() @Get('categories') tree() { return this.categories.tree(); }
  @Public() @Get('home') feed(@Me() actor: Actor | null) { return this.home.feed(actor); }
  @Public() @Get('products') find(@ZQuery(productQuerySchema) q: z.output<typeof productQuerySchema>) { return this.search.search(q); }
  // Before :slug, or "compare" would be read as a product.
  @Public() @Get('products/compare') compare(@Me() actor: Actor | null, @ZQuery(compareQuery) q: z.output<typeof compareQuery>) { return this.products.compare(actor, q.ids); }
  @Public() @Get('products/:slug') product(@Me() actor: Actor | null, @Param('slug', Key) slug: string) { return this.products.detail(actor, slug); }
  @Public() @Get('products/:slug/similar') similar(@Param('slug', Key) slug: string) { return this.products.similar(slug); }
  @Public() @Get('products/:slug/reviews') reviewPage(@Param('slug', Key) slug: string, @ZQuery(pageQuery) q: z.output<typeof pageQuery>) { return this.reviews.page(slug, q.page); }
  @Public() @Get('suppliers') findSuppliers(@ZQuery(supplierQuerySchema) q: z.output<typeof supplierQuerySchema>) { return this.suppliers.search(q); }
  @Public() @Get('suppliers/:slug') storefront(@Me() actor: Actor | null, @Param('slug', Key) slug: string) { return this.suppliers.storefront(actor, slug); }
  @Public() @Post('search/interpret')
  interpret(@Me() actor: Actor | null, @Req() req: Request, @ZBody(interpretSchema) body: z.output<typeof interpretSchema>) { return this.interpreter.interpret(actor, req.ip ?? 'unknown', body); }

  @Get('saved') saved(@Me() actor: Actor) { return this.savedItems.list(actor.userId); }
  @Put('saved/products/:id') saveProduct(@Me() actor: Actor, @Param('id', Key) id: string) { return this.savedItems.saveProduct(actor.userId, id); }
  @Delete('saved/products/:id') unsaveProduct(@Me() actor: Actor, @Param('id', Key) id: string) { return this.savedItems.unsaveProduct(actor.userId, id); }
  @Put('saved/suppliers/:orgId') saveSupplier(@Me() actor: Actor, @Param('orgId', Key) id: string) { return this.savedItems.saveSupplier(actor.userId, id); }
  @Delete('saved/suppliers/:orgId') unsaveSupplier(@Me() actor: Actor, @Param('orgId', Key) id: string) { return this.savedItems.unsaveSupplier(actor.userId, id); }
  @Get('recent') recent(@Me() actor: Actor) { return this.products.recent(actor.userId); }
  @Post('products/:id/reviews') @UseGuards(OrgGuard)
  review(@Me() actor: OrgActor, @Param('id', Key) id: string, @ZBody(reviewSchema) body: z.output<typeof reviewSchema>) { return this.reviews.create(actor, id, body); }
}
