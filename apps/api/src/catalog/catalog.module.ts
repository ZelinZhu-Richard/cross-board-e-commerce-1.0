import { Module } from '@nestjs/common';
import { CatalogController } from './catalog.controller.js';
import { CategoryService } from './categories.service.js';
import { HomeService } from './home.service.js';
import { InterpretService } from './interpret.service.js';
import { ListingAssistService } from './listing-assist.service.js';
import { ManageProductService } from './manage-products.service.js';
import { ManageStorefrontService } from './manage-storefront.service.js';
import { ManageController } from './manage.controller.js';
import { OverviewService } from './overview.service.js';
import { ProductService } from './products.service.js';
import { ReviewService } from './reviews.service.js';
import { SavedService } from './saved.service.js';
import { SearchService } from './search.service.js';
import { SupplierService } from './suppliers.service.js';

@Module({
  controllers: [CatalogController, ManageController],
  providers: [CategoryService, SupplierService, ProductService, SearchService, HomeService, SavedService, ReviewService, InterpretService, ManageProductService, ManageStorefrontService, ListingAssistService, OverviewService],
  exports: [CategoryService, SupplierService, ProductService, SearchService],
})
export class CatalogModule {}
