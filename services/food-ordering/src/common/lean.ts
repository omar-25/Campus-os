import type { Types } from 'mongoose';

/** Turns a lean Mongo document into a plain record with a string `id`. */
export function withId<T extends { _id: Types.ObjectId | string }>(
  doc: T,
): Omit<T, '_id' | '__v'> & { id: string } {
  const { _id, __v: _version, ...rest } = doc as T & { __v?: number };
  return { ...rest, id: String(_id) };
}
