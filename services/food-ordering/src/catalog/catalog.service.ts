import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isAdmin, Role } from '../auth/jwt.guard.js';
import type { AuthenticatedUser } from '../auth/jwt.guard.js';
import { currentPrice } from './catalog.schemas.js';
import type { MenuItemRecord, ShopRecord } from './catalog.schemas.js';
import {
  MenuItemsRepository,
  ShopsRepository,
} from './catalog.repositories.js';
import type { MenuItemChanges } from './catalog.repositories.js';
import type {
  CreateMenuItemDto,
  CreateShopDto,
  UpdateMenuItemDto,
  UpdateShopDto,
} from './dto/catalog.dto.js';

/** Admins manage every shop; restaurant staff only the shops they run. */
export function canManageShop(user: AuthenticatedUser, shop: ShopRecord) {
  return (
    isAdmin(user) ||
    (user.roles.includes(Role.RESTAURANT_STAFF) &&
      shop.staffIds.includes(user.sub))
  );
}

/** What students see: the price to pay now, and the offer if one runs. */
export function toMenuView(item: MenuItemRecord, now = new Date()) {
  const price = currentPrice(item, now);
  return {
    id: item.id,
    shopId: item.shopId,
    name: item.name,
    description: item.description,
    available: item.available,
    price,
    regularPrice: item.price,
    onOffer: price !== item.price,
    offerEndsAt: price !== item.price ? (item.offer?.endsAt ?? null) : null,
  };
}

@Injectable()
export class CatalogService {
  constructor(
    private readonly shops: ShopsRepository,
    private readonly items: MenuItemsRepository,
  ) {}

  listShops() {
    return this.shops.findAll();
  }

  listMyShops(user: AuthenticatedUser) {
    return this.shops.findByStaff(user.sub);
  }

  async getShopWithMenu(shopId: string, user: AuthenticatedUser) {
    const shop = await this.getShop(shopId);
    const items = await this.items.findByShop(shopId);
    // Staff see unavailable items too, so they can switch them back on.
    const visible = canManageShop(user, shop)
      ? items
      : items.filter((item) => item.available);
    return { ...shop, menu: visible.map((item) => toMenuView(item)) };
  }

  createShop(dto: CreateShopDto) {
    return this.shops.create({
      name: dto.name,
      location: dto.location,
      isOpen: true,
      staffIds: dto.staffIds ?? [],
    });
  }

  async updateShop(
    shopId: string,
    dto: UpdateShopDto,
    user: AuthenticatedUser,
  ) {
    await this.getManagedShop(shopId, user);
    const updated = await this.shops.update(shopId, dto);
    if (!updated) throw new NotFoundException('Shop not found');
    return updated;
  }

  async setStaff(shopId: string, staffIds: string[]) {
    const updated = await this.shops.update(shopId, { staffIds });
    if (!updated) throw new NotFoundException('Shop not found');
    return updated;
  }

  async addMenuItem(
    shopId: string,
    dto: CreateMenuItemDto,
    user: AuthenticatedUser,
  ) {
    await this.getManagedShop(shopId, user);
    const offer = dto.offer ? toOffer(dto.offer) : null;
    assertOfferBelowPrice(dto.price, offer);
    return this.items.create({
      shopId,
      name: dto.name,
      description: dto.description ?? '',
      price: dto.price,
      available: dto.available ?? true,
      offer,
    });
  }

  async updateMenuItem(
    shopId: string,
    itemId: string,
    dto: UpdateMenuItemDto,
    user: AuthenticatedUser,
  ) {
    await this.getManagedShop(shopId, user);
    const item = await this.items.findInShop(shopId, itemId);
    if (!item) throw new NotFoundException('Menu item not found');

    const changes: MenuItemChanges = {};
    if (dto.name !== undefined) changes.name = dto.name;
    if (dto.description !== undefined) changes.description = dto.description;
    if (dto.price !== undefined) changes.price = dto.price;
    if (dto.available !== undefined) changes.available = dto.available;
    if (dto.offer !== undefined) {
      changes.offer = dto.offer === null ? null : toOffer(dto.offer);
    }
    assertOfferBelowPrice(
      changes.price ?? item.price,
      changes.offer === undefined ? item.offer : changes.offer,
    );

    const updated = await this.items.update(shopId, itemId, changes);
    if (!updated) throw new NotFoundException('Menu item not found');
    return updated;
  }

  async deleteMenuItem(
    shopId: string,
    itemId: string,
    user: AuthenticatedUser,
  ) {
    await this.getManagedShop(shopId, user);
    if (!(await this.items.delete(shopId, itemId))) {
      throw new NotFoundException('Menu item not found');
    }
  }

  async getShop(shopId: string): Promise<ShopRecord> {
    const shop = await this.shops.findById(shopId);
    if (!shop) throw new NotFoundException('Shop not found');
    return shop;
  }

  async getManagedShop(shopId: string, user: AuthenticatedUser) {
    const shop = await this.getShop(shopId);
    if (!canManageShop(user, shop)) {
      throw new ForbiddenException('You do not manage this shop');
    }
    return shop;
  }
}

function toOffer(dto: { price: number; endsAt?: Date }) {
  return { price: dto.price, endsAt: dto.endsAt ?? null };
}

function assertOfferBelowPrice(
  price: number,
  offer: MenuItemRecord['offer'] | undefined,
) {
  if (offer && offer.price >= price) {
    throw new BadRequestException('Offer price must be below the item price');
  }
}
