import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model } from 'mongoose';
import { User, UserDocument, UserRole } from './users.schema.js';

export interface CreateUserData {
  name: string;
  email: string;
  password: string;
}

@Injectable()
export class UsersRepository {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
  ) {}

  async create(data: CreateUserData): Promise<UserDocument> {
    return this.userModel.create(data);
  }

  async findByEmail(email: string): Promise<UserDocument | null> {
    return this.userModel
      .findOne({ email: email.trim().toLowerCase() })
      .select('+password')
      .exec();
  }

  async findByIds(ids: string[]): Promise<UserDocument[]> {
    const valid = ids.filter((id) => isValidObjectId(id));
    if (!valid.length) return [];
    return this.userModel.find({ _id: { $in: valid } }).exec();
  }

  async findById(id: string): Promise<UserDocument | null> {
    if (!isValidObjectId(id)) return null;
    return this.userModel.findById(id).exec();
  }

  async update(
  id: string,
  data: Partial<Pick<CreateUserData, 'name' | 'password'>>,
): Promise<UserDocument | null> {
  if (!isValidObjectId(id)) return null;
  return this.userModel
    .findByIdAndUpdate(id, data, { new: true, runValidators: true })
    .exec();
}

async addRole(id: string, role: UserRole): Promise<UserDocument | null> {
  if (!isValidObjectId(id)) return null;
  return this.userModel
    .findByIdAndUpdate(
      id,
      { $addToSet: { roles: role } },
      { returnDocument: 'after' },
    )
    .exec();
}

// Only matches users with at least two roles, so nobody ends up with none.
async removeRole(id: string, role: UserRole): Promise<UserDocument | null> {
  if (!isValidObjectId(id)) return null;
  return this.userModel
    .findOneAndUpdate(
      { _id: id, 'roles.1': { $exists: true } },
      { $pull: { roles: role } },
      { returnDocument: 'after' },
    )
    .exec();
}

async delete(id: string): Promise<UserDocument | null> {
  if (!isValidObjectId(id)) return null;
  return this.userModel.findByIdAndDelete(id).exec();
}

}