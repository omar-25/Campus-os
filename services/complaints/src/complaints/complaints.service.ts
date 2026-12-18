import { createHash, randomUUID } from 'node:crypto';
import { EventEmitter, once } from 'node:events';
import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Complaint } from './complaint.schema.js';
import type { ComplaintDocument, ComplaintStatus } from './complaint.schema.js';
import type { CreateComplaintDto, NextComplaintStatus } from './complaint.dto.js';

const newestFirst = { createdAt: -1, _id: -1 } as const;
const updateWaitMs = 5_000;

const previousStatus: Record<NextComplaintStatus, ComplaintStatus> = {
  in_progress: 'open',
  resolved: 'in_progress',
};

function complaintId(id: string) {
  if (!/^[0-9a-f]{24}$/i.test(id)) throw new NotFoundException('Complaint not found.');
  return new Types.ObjectId(id);
}

function complaintResponse(complaint: ComplaintDocument) {
  return {
    id: complaint._id.toString(),
    subject: complaint.subject,
    description: complaint.description,
    category: complaint.category,
    courseCode: complaint.courseCode,
    anonymous: complaint.anonymous,
    status: complaint.status,
    replies: complaint.replies.map((reply) => ({
      id: reply.id,
      message: reply.message,
      createdAt: reply.createdAt.toISOString(),
    })),
    createdAt: complaint.createdAt.toISOString(),
    updatedAt: complaint.updatedAt.toISOString(),
  };
}

function adminResponse(complaint: ComplaintDocument) {
  return {
    ...complaintResponse(complaint),
    studentId: complaint.anonymous ? null : complaint.ownerId,
  };
}

@Injectable()
export class ComplaintsService {
  private readonly changes = new EventEmitter().setMaxListeners(0);

  constructor(@InjectModel(Complaint.name) private readonly complaints: Model<Complaint>) {}

  async submit(ownerId: string, input: CreateComplaintDto) {
    const complaint = await this.complaints.create({
      ownerId,
      subject: input.subject,
      description: input.description,
      category: input.category,
      courseCode: input.category === 'courses' ? input.courseCode : null,
      anonymous: input.anonymous,
    });
    this.changes.emit('owner:' + ownerId);
    return complaintResponse(complaint);
  }

  async listMine(ownerId: string) {
    const complaints = await this.complaints.find({ ownerId }).sort(newestFirst).exec();
    return complaints.map(complaintResponse);
  }

  private async snapshotFor(ownerId: string) {
    const complaints = await this.listMine(ownerId);
    const revision = createHash('sha256').update(JSON.stringify(complaints)).digest('hex');
    return { complaints, revision };
  }

  async watchMine(ownerId: string, revision: string | undefined, signal: AbortSignal) {
    if (signal.aborted) return null;
    if (!revision) return this.snapshotFor(ownerId);

    const finished = new AbortController();
    const waitSignal = AbortSignal.any([signal, finished.signal, AbortSignal.timeout(updateWaitMs)]);
    // Subscribe before reading so a write during the database read also wakes this request.
    const changed = once(this.changes, 'owner:' + ownerId, { signal: waitSignal }).then(
      () => true,
      () => false,
    );
    try {
      const current = await this.snapshotFor(ownerId);
      if (current.revision !== revision) return current;
      if (!(await changed) || signal.aborted) return null;

      const latest = await this.snapshotFor(ownerId);
      return latest.revision === revision ? null : latest;
    } finally {
      finished.abort();
    }
  }

  async getMine(ownerId: string, id: string) {
    const complaint = await this.complaints.findOne({ _id: complaintId(id), ownerId }).exec();
    if (!complaint) throw new NotFoundException('Complaint not found.');
    return complaintResponse(complaint);
  }

  async listForAdmin() {
    const complaints = await this.complaints.find().sort(newestFirst).exec();
    return complaints.map(adminResponse);
  }

  async getForAdmin(id: string) {
    const complaint = await this.complaints.findById(complaintId(id)).exec();
    if (!complaint) throw new NotFoundException('Complaint not found.');
    return adminResponse(complaint);
  }

  async reply(adminId: string, id: string, message: string) {
    const complaint = await this.complaints.findByIdAndUpdate(
      complaintId(id),
      { $push: { replies: { id: randomUUID(), authorId: adminId, message, createdAt: new Date() } } },
      { returnDocument: 'after', runValidators: true },
    ).exec();
    if (!complaint) throw new NotFoundException('Complaint not found.');
    this.changes.emit('owner:' + complaint.ownerId);
    return adminResponse(complaint);
  }

  async setStatus(id: string, status: NextComplaintStatus) {
    const _id = complaintId(id);
    const updated = await this.complaints.findOneAndUpdate(
      { _id, status: previousStatus[status] },
      { $set: { status } },
      { returnDocument: 'after', runValidators: true },
    ).exec();
    if (updated) {
      this.changes.emit('owner:' + updated.ownerId);
      return adminResponse(updated);
    }

    const current = await this.complaints.findById(_id).exec();
    if (!current) throw new NotFoundException('Complaint not found.');
    if (current.status === status) return adminResponse(current);

    throw new ConflictException('Status must move from Open to In progress to Resolved.');
  }
}
