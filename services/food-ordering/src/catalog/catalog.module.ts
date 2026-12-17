import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module.js';
import { CatalogController } from './catalog.controller.js';
import {
  MenuItemsRepository,
  ShopsRepository,
} from './catalog.repositories.js';
import {
  MenuItem,
  MenuItemSchema,
  Shop,
  ShopSchema,
} from './catalog.schemas.js';
import { CatalogService } from './catalog.service.js';

@Module({
  imports: [
    AuthModule,
    MongooseModule.forFeature([
      { name: Shop.name, schema: ShopSchema },
      { name: MenuItem.name, schema: MenuItemSchema },
    ]),
  ],
  controllers: [CatalogController],
  providers: [CatalogService, ShopsRepository, MenuItemsRepository],
  exports: [CatalogService, MenuItemsRepository],
})
export class CatalogModule {}
