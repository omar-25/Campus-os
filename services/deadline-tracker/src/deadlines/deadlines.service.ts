import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { Deadline } from "./deadline.schema.js";
import type { DeadlineDocument } from "./deadline.schema.js";
import type { SaveDeadlineDto } from "./deadline.dto.js";

const reminderLeadMs = 24 * 60 * 60 * 1000;

function deadlineResponse(deadline: DeadlineDocument) {
  return {
    id: deadline._id.toString(),
    title: deadline.title,
    course: deadline.course,
    kind: deadline.kind,
    dueAt: deadline.dueAt.toISOString(),
    completedAt: deadline.completedAt?.toISOString() ?? null,
    reminderRaisedAt: deadline.reminderRaisedAt?.toISOString() ?? null,
  };
}

function dueDate(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) {
    throw new BadRequestException("Choose a due date and time in the future.");
  }
  return date;
}

function ownedDeadline(ownerId: string, id: string) {
  if (!/^[0-9a-f]{24}$/i.test(id))
    throw new NotFoundException("Deadline not found.");
  return { ownerId, _id: new Types.ObjectId(id) };
}

@Injectable()
export class DeadlinesService {
  constructor(
    @InjectModel(Deadline.name) private readonly deadlines: Model<Deadline>,
  ) {}

  async list(ownerId: string) {
    const deadlines = await this.deadlines
      .find({ ownerId })
      .sort({ dueAt: 1, _id: 1 })
      .exec();
    return deadlines.map(deadlineResponse);
  }

  async create(ownerId: string, input: SaveDeadlineDto) {
    const deadline = await this.deadlines.create({
      ...input,
      ownerId,
      dueAt: dueDate(input.dueAt),
    });
    return deadlineResponse(deadline);
  }

  async update(ownerId: string, id: string, input: SaveDeadlineDto) {
    const deadline = await this.deadlines
      .findOneAndUpdate(
        ownedDeadline(ownerId, id),
        { $set: { ...input, dueAt: dueDate(input.dueAt) } },
        { returnDocument: "after", runValidators: true },
      )
      .exec();
    if (!deadline) throw new NotFoundException("Deadline not found.");
    return deadlineResponse(deadline);
  }

  async setCompletion(ownerId: string, id: string, completed: boolean) {
    const deadline = await this.deadlines
      .findOneAndUpdate(
        ownedDeadline(ownerId, id),
        [
          {
            $set: {
              completedAt: completed
                ? { $ifNull: ["$completedAt", "$$NOW"] }
                : null,
            },
          },
        ],
        { returnDocument: "after", updatePipeline: true },
      )
      .exec();
    if (!deadline) throw new NotFoundException("Deadline not found.");
    return deadlineResponse(deadline);
  }

  async remove(ownerId: string, id: string) {
    const result = await this.deadlines
      .deleteOne(ownedDeadline(ownerId, id))
      .exec();
    if (result.deletedCount === 0)
      throw new NotFoundException("Deadline not found.");
  }

  async raiseDueReminders(now = new Date()) {
    const cutoff = new Date(now.getTime() + reminderLeadMs);

    await this.deadlines
      .updateMany(
        {
          dueAt: { $gt: now, $lte: cutoff },
          completedAt: null,
          reminderRaisedAt: null,
        },
        { $set: { reminderRaisedAt: now } },
      )
      .exec();
  }
}
