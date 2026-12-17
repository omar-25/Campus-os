import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  CurrentUser,
  JwtGuard,
  Role,
  Roles,
  RolesGuard,
} from '../auth/jwt.guard.js';
import type { AuthenticatedUser } from '../auth/jwt.guard.js';
import { ObjectIdPipe } from '../common/object-id.pipe.js';
import { CatalogService } from './catalog.service.js';
import {
  CreateMenuItemDto,
  CreateShopDto,
  SetShopStaffDto,
  UpdateMenuItemDto,
  UpdateShopDto,
} from './dto/catalog.dto.js';

const MANAGERS = [Role.RESTAURANT_STAFF, Role.ADMIN];

@ApiTags('shops')
@ApiBearerAuth()
@Controller('shops')
@UseGuards(JwtGuard, RolesGuard)
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  listShops() {
    return this.catalog.listShops();
  }

  @Get('mine')
  @Roles(Role.RESTAURANT_STAFF)
  listMyShops(@CurrentUser() user: AuthenticatedUser) {
    return this.catalog.listMyShops(user);
  }

  @Get(':shopId')
  getShop(
    @Param('shopId', ObjectIdPipe) shopId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.catalog.getShopWithMenu(shopId, user);
  }

  @Post()
  @Roles(Role.ADMIN)
  createShop(@Body() dto: CreateShopDto) {
    return this.catalog.createShop(dto);
  }

  @Patch(':shopId')
  @Roles(...MANAGERS)
  updateShop(
    @Param('shopId', ObjectIdPipe) shopId: string,
    @Body() dto: UpdateShopDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.catalog.updateShop(shopId, dto, user);
  }

  @Put(':shopId/staff')
  @Roles(Role.ADMIN)
  setStaff(
    @Param('shopId', ObjectIdPipe) shopId: string,
    @Body() dto: SetShopStaffDto,
  ) {
    return this.catalog.setStaff(shopId, dto.staffIds);
  }

  @Post(':shopId/menu')
  @Roles(...MANAGERS)
  addMenuItem(
    @Param('shopId', ObjectIdPipe) shopId: string,
    @Body() dto: CreateMenuItemDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.catalog.addMenuItem(shopId, dto, user);
  }

  @Patch(':shopId/menu/:itemId')
  @Roles(...MANAGERS)
  updateMenuItem(
    @Param('shopId', ObjectIdPipe) shopId: string,
    @Param('itemId', ObjectIdPipe) itemId: string,
    @Body() dto: UpdateMenuItemDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.catalog.updateMenuItem(shopId, itemId, dto, user);
  }

  @Delete(':shopId/menu/:itemId')
  @Roles(...MANAGERS)
  @HttpCode(204)
  async deleteMenuItem(
    @Param('shopId', ObjectIdPipe) shopId: string,
    @Param('itemId', ObjectIdPipe) itemId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.catalog.deleteMenuItem(shopId, itemId, user);
  }
}
