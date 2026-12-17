import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import type { CodeFields } from '../codes/one-time-codes.js';
import { PasswordReset, PasswordResetDocument } from './password-reset.schema.js';

export type NewPasswordReset = Pick<
  PasswordReset,
  'resetId' | 'userId' | 'email' | 'name'
> &
  CodeFields;

@Injectable()
export class PasswordResetRepository {
  constructor(
    @InjectModel(PasswordReset.name)
    private readonly model: Model<PasswordResetDocument>,
  ) {}

  async create(data: NewPasswordReset): Promise<PasswordReset> {
    return (await this.model.create(data)).toObject();
  }

  async findByResetId(resetId: string): Promise<PasswordReset | null> {
    return this.model.findOne({ resetId }).lean().exec();
  }

  async findByTokenHash(tokenHash: string): Promise<PasswordReset | null> {
    return this.model.findOne({ tokenHash }).lean().exec();
  }

  async lastSentTo(email: string): Promise<Date | null> {
    const latest = await this.model
      .findOne({ email: email.trim().toLowerCase() })
      .sort({ sentAt: -1 })
      .select('sentAt')
      .lean()
      .exec();
    return latest?.sentAt ?? null;
  }

  async addAttempt(resetId: string): Promise<number> {
    const updated = await this.model
      .findOneAndUpdate({ resetId }, { $inc: { attempts: 1 } }, { returnDocument: 'after' })
      .lean()
      .exec();
    return updated?.attempts ?? Infinity;
  }

  async replaceCode(resetId: string, code: CodeFields): Promise<void> {
    await this.model.updateOne({ resetId }, { ...code, attempts: 0 }).exec();
  }

  async setToken(resetId: string, tokenHash: string, tokenExpiresAt: Date): Promise<void> {
    await this.model
      .updateOne({ resetId }, { tokenHash, tokenExpiresAt, codeExpiresAt: new Date(0) })
      .exec();
  }

  async deleteByResetId(resetId: string): Promise<void> {
    await this.model.deleteOne({ resetId }).exec();
  }

  async deleteAllForUser(userId: string): Promise<void> {
    await this.model.deleteMany({ userId }).exec();
  }
}
