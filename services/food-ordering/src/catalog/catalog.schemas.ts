import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { Piasters } from '../common/money.js';

@Schema({ timestamps: true, collection: 'shops' })
export class Shop {
  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true, trim: true })
  location: string;

  @Prop({ required: true, default: true })
  isOpen: boolean;

  /** Auth user IDs of the restaurant staff who run this shop. */
  @Prop({ type: [String], default: [] })
  staffIds: string[];
}

export const ShopSchema = SchemaFactory.createForClass(Shop);
ShopSchema.index({ staffIds: 1 });

@Schema({ _id: false })
export class Offer {
  @Prop({ type: Number, required: true })
  price: Piasters;

  /** The offer stops applying at this time. No end date: until removed. */
  @Prop({ type: Date, default: null })
  endsAt: Date | null;
}

const OfferSchema = SchemaFactory.createForClass(Offer);

@Schema({ timestamps: true, collection: 'menu_items' })
export class MenuItem {
  @Prop({ required: true, index: true })
  shopId: string;

  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ trim: true, default: '' })
  description: string;

  @Prop({ type: Number, required: true })
  price: Piasters;

  @Prop({ required: true, default: true })
  available: boolean;

  @Prop({ type: OfferSchema, default: null })
  offer: Offer | null;
}

export const MenuItemSchema = SchemaFactory.createForClass(MenuItem);

export interface ShopRecord {
  id: string;
  name: string;
  location: string;
  isOpen: boolean;
  staffIds: string[];
}

export interface MenuItemRecord {
  id: string;
  shopId: string;
  name: string;
  description: string;
  price: Piasters;
  available: boolean;
  offer: { price: Piasters; endsAt: Date | null } | null;
}

/** The price a student pays right now: the offer price while it runs. */
export function currentPrice(item: MenuItemRecord, now: Date): Piasters {
  const offer = item.offer;
  if (offer && (!offer.endsAt || offer.endsAt > now)) return offer.price;
  return item.price;
}
