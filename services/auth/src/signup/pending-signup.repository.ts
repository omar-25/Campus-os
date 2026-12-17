import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  PendingSignup,
  PendingSignupDocument,
} from './pending-signup.schema.js';

export type NewPendingSignup = Omit<PendingSignup, 'attempts' | 'createdAt'>;

@Injectable()
export class PendingSignupRepository {
  constructor(
    @InjectModel(PendingSignup.name)
    private readonly model: Model<PendingSignupDocument>,
  ) {}

  async create(data: NewPendingSignup): Promise<PendingSignup> {
    return (await this.model.create(data)).toObject();
  }

  async findBySignupId(signupId: string): Promise<PendingSignup | null> {
    return this.model.findOne({ signupId }).lean().exec();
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

  async addAttempt(signupId: string): Promise<number> {
    const updated = await this.model
      .findOneAndUpdate({ signupId }, { $inc: { attempts: 1 } }, { returnDocument: 'after' })
      .lean()
      .exec();
    return updated?.attempts ?? Infinity;
  }

  async replaceCode(
    signupId: string,
    code: Pick<PendingSignup, 'codeHash' | 'codeExpiresAt' | 'sentAt'>,
  ): Promise<void> {
    await this.model.updateOne({ signupId }, { ...code, attempts: 0 }).exec();
  }

  async deleteBySignupId(signupId: string): Promise<void> {
    await this.model.deleteOne({ signupId }).exec();
  }

  async deleteAllFor(email: string): Promise<void> {
    await this.model.deleteMany({ email: email.trim().toLowerCase() }).exec();
  }
}
