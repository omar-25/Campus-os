import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { withId } from '../common/lean.js';
import { MenuItem, Shop } from './catalog.schemas.js';
import type { MenuItemRecord, ShopRecord } from './catalog.schemas.js';

export type NewShop = Omit<ShopRecord, 'id'>;
export type ShopChanges = Partial<NewShop>;
export type NewMenuItem = Omit<MenuItemRecord, 'id'>;
export type MenuItemChanges = Partial<Omit<NewMenuItem, 'shopId'>>;

@Injectable()
export class ShopsRepository {
  constructor(@InjectModel(Shop.name) private readonly shops: Model<Shop>) {}

  async create(data: NewShop): Promise<ShopRecord> {
    const created = await this.shops.create(data);
    return withId(created.toObject());
  }

  async findAll(): Promise<ShopRecord[]> {
    const docs = await this.shops.find().sort({ name: 1 }).lean().exec();
    return docs.map(withId);
  }

  async findByStaff(userId: string): Promise<ShopRecord[]> {
    const docs = await this.shops
      .find({ staffIds: userId })
      .sort({ name: 1 })
      .lean()
      .exec();
    return docs.map(withId);
  }

  async findById(id: string): Promise<ShopRecord | null> {
    const doc = await this.shops.findById(id).lean().exec();
    return doc && withId(doc);
  }

  async update(id: string, changes: ShopChanges): Promise<ShopRecord | null> {
    const doc = await this.shops
      .findByIdAndUpdate(
        id,
        { $set: changes },
        { returnDocument: 'after', runValidators: true },
      )
      .lean()
      .exec();
    return doc && withId(doc);
  }
}

@Injectable()
export class MenuItemsRepository {
  constructor(
    @InjectModel(MenuItem.name) private readonly items: Model<MenuItem>,
  ) {}

  async create(data: NewMenuItem): Promise<MenuItemRecord> {
    const created = await this.items.create(data);
    return withId(created.toObject());
  }

  async findByShop(shopId: string): Promise<MenuItemRecord[]> {
    const docs = await this.items
      .find({ shopId })
      .sort({ name: 1 })
      .lean()
      .exec();
    return docs.map(withId);
  }

  async findManyInShop(
    shopId: string,
    ids: string[],
  ): Promise<MenuItemRecord[]> {
    const docs = await this.items
      .find({ shopId, _id: { $in: ids } })
      .lean()
      .exec();
    return docs.map(withId);
  }

  async findInShop(shopId: string, id: string): Promise<MenuItemRecord | null> {
    const doc = await this.items.findOne({ _id: id, shopId }).lean().exec();
    return doc && withId(doc);
  }

  async update(
    shopId: string,
    id: string,
    changes: MenuItemChanges,
  ): Promise<MenuItemRecord | null> {
    const doc = await this.items
      .findOneAndUpdate(
        { _id: id, shopId },
        { $set: changes },
        { returnDocument: 'after', runValidators: true },
      )
      .lean()
      .exec();
    return doc && withId(doc);
  }

  async delete(shopId: string, id: string): Promise<boolean> {
    const result = await this.items.deleteOne({ _id: id, shopId }).exec();
    return result.deletedCount === 1;
  }
}
