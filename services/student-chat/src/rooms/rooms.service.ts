import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import {
  isObjectIdOrHexString,
  type ClientSession,
  type Connection,
  type Model,
} from 'mongoose';
import { CoursesService } from '../courses/courses.service.js';
import { Message } from '../messages/schemas/message.schema.js';
import { CreateSubgroupDto } from './dto/create-subgroup.dto.js';
import {
  CreateCourseRoomDto,
  EditCourseRoomDto,
} from './dto/manage-room.dto.js';
import {
  Membership,
  type MembershipDocument,
} from './schemas/membership.schema.js';
import { Room, type RoomDocument } from './schemas/room.schema.js';
import { RoomGrant } from './schemas/room-grant.schema.js';
import {
  SubgroupRequest,
  type SubgroupRequestDocument,
} from './schemas/subgroup-request.schema.js';
import type { AuthAccount } from '../auth/auth-accounts.service.js';

@Injectable()
export class RoomsService {
  constructor(
    @InjectModel(Room.name) private readonly roomModel: Model<RoomDocument>,
    @InjectModel(Membership.name)
    private readonly membershipModel: Model<MembershipDocument>,
    private readonly coursesService: CoursesService,
    @InjectConnection() private readonly connection: Connection,
    @InjectModel(Message.name) private readonly messageModel: Model<Message>,
    @InjectModel(RoomGrant.name) private readonly grantModel: Model<RoomGrant>,
    @InjectModel(SubgroupRequest.name)
    private readonly subgroupRequests: Model<SubgroupRequestDocument>,
  ) {}

  async getMyRooms(studentId: string, roles: string[] = ['student']) {
    const courses = roles.includes('student')
      ? this.coursesService.getStudentCourses(studentId)
      : [];
    const memberships = await this.membershipModel.find({ studentId }).exec();
    const roomIds = memberships.map((membership) => membership.roomId);
    const grants = memberships
      .filter((membership) => membership.grantedBy)
      .map(({ roomId }) => roomId);
    const granted = new Set(grants.map(String));
    const courseFilter = { courseId: { $in: courses } };
    const rooms = await this.roomModel
      .find({
        _id: { $in: roomIds },
        ...(grants.length
          ? { $or: [courseFilter, { _id: { $in: grants } }] }
          : courseFilter),
      })
      .exec();
    const joinedCourses = new Set(
      rooms
        .filter((room) => room.type === 'course')
        .map((room) => String(room._id)),
    );
    return rooms.filter(
      (room) =>
        granted.has(String(room._id)) ||
        room.type === 'course' ||
        (courses.includes(room.courseId) &&
          joinedCourses.has(room.parentRoomId ?? '')),
    );
  }

  getAvailableRooms(studentId: string) {
    return this.roomModel
      .find({
        type: 'course',
        courseId: { $in: this.coursesService.getStudentCourses(studentId) },
      })
      .sort({ courseId: 1 })
      .exec();
  }

  async joinCourseRoom(studentId: string, courseId: string) {
    this.requireEnrollment(studentId, courseId);
    return this.connection.transaction(async (session) => {
      const room = await this.roomModel
        .findOne({ courseId, type: 'course' }, null, { session })
        .exec();
      if (!room) throw new NotFoundException('Course room not found');
      await this.lockCourse(room, session);
      await this.joinMembership(room, studentId, session);
      return room;
    });
  }

  async requestSubgroup(studentId: string, dto: CreateSubgroupDto) {
    return this.withRoomWrite(dto.parentRoomId, async (parent, session) => {
      this.requireCourse(parent);
      await this.memberState(parent, studentId, session);
      const [request] = await this.subgroupRequests.create(
        [
          {
            parentRoomId: parent._id,
            courseId: parent.courseId,
            studentId,
            name: dto.name,
            description: dto.description ?? '',
            status: 'pending',
          },
        ],
        { session },
      );
      return request;
    });
  }

  getMySubgroupRequests(studentId: string) {
    return this.subgroupRequests
      .find({ studentId })
      .sort({ createdAt: -1, _id: -1 })
      .exec();
  }

  getPendingSubgroupRequests() {
    return this.subgroupRequests
      .find({ status: 'pending' })
      .sort({ createdAt: 1, _id: 1 })
      .exec();
  }

  async approveSubgroupRequest(requestId: string, adminId: string) {
    const request = await this.getPendingRequest(requestId);
    return this.withRoomWrite(
      String(request.parentRoomId),
      async (parent, session) => {
        this.requireCourse(parent);
        // Claim the pending request before inserting anything inside this transaction.
        const claimed = await this.updatePendingRequest(
          requestId,
          { status: 'approved', reviewedBy: adminId },
          session,
        );
        const { displayName } = await this.memberState(
          parent,
          claimed.studentId,
          session,
        );
        const subgroup = await this.insertSubgroup(
          parent,
          claimed.studentId,
          claimed,
          session,
        );
        if (
          this.coursesService.hasCourseAccess(
            claimed.studentId,
            parent.courseId,
          )
        ) {
          await this.joinMembership(subgroup, claimed.studentId, session);
        } else {
          // The approving admin grants access to this subgroup only.
          await this.recordRoomGrant(
            subgroup,
            claimed.studentId,
            adminId,
            displayName,
            session,
          );
        }
        claimed.subgroupId = subgroup._id;
        await claimed.save({ session });
        return claimed;
      },
    );
  }

  async rejectSubgroupRequest(
    requestId: string,
    adminId: string,
    rejectionReason: string,
  ) {
    this.checkRequestId(requestId);
    return this.updatePendingRequest(requestId, {
      status: 'rejected',
      reviewedBy: adminId,
      rejectionReason,
    });
  }

  createAdminSubgroup(adminId: string, dto: CreateSubgroupDto) {
    return this.withRoomWrite(dto.parentRoomId, (parent, session) => {
      this.requireCourse(parent);
      return this.insertSubgroup(parent, adminId, dto, session);
    });
  }

  private async insertSubgroup(
    parent: RoomDocument,
    createdBy: string,
    fields: Pick<CreateSubgroupDto, 'name' | 'description'>,
    session: ClientSession,
  ) {
    const [subgroup] = await this.roomModel.create(
      [
        {
          name: fields.name,
          description: fields.description ?? '',
          courseId: parent.courseId,
          type: 'subgroup',
          parentRoomId: String(parent._id),
          createdBy,
        },
      ],
      { session },
    );
    return subgroup;
  }

  private requireCourse(room: RoomDocument) {
    if (room.type !== 'course')
      throw new NotFoundException('Parent course room not found');
  }

  private checkRequestId(id: string) {
    if (!isObjectIdOrHexString(id))
      throw new BadRequestException('Invalid subgroup request ID');
  }

  private async getPendingRequest(id: string, session?: ClientSession) {
    this.checkRequestId(id);
    const request = await this.subgroupRequests
      .findById(id, null, { session })
      .exec();
    if (!request) throw new NotFoundException('Subgroup request not found');
    if (request.status !== 'pending')
      throw new ConflictException('Subgroup request is already resolved');
    return request;
  }

  private async updatePendingRequest(
    id: string,
    changes: Pick<SubgroupRequest, 'status'> &
      Partial<Pick<SubgroupRequest, 'reviewedBy' | 'rejectionReason'>>,
    session?: ClientSession,
  ) {
    const updated = await this.subgroupRequests
      .findOneAndUpdate(
        { _id: id, status: 'pending' },
        { $set: changes },
        { session, returnDocument: 'after' },
      )
      .exec();
    if (!updated) {
      await this.getPendingRequest(id, session);
      throw new ConflictException('Subgroup request could not be resolved');
    }
    return updated;
  }

  async getSubgroups(studentId: string, parentRoomId: string) {
    const parent = await this.getRoom(parentRoomId);
    if (parent.type !== 'course')
      throw new NotFoundException('Parent course room not found');
    this.requireEnrollment(studentId, parent.courseId);
    await this.memberState(parent, studentId);
    return this.roomModel
      .find({ parentRoomId: parent._id.toString(), type: 'subgroup' })
      .exec();
  }

  async joinSubgroup(studentId: string, subgroupId: string) {
    return this.withRoomWrite(subgroupId, async (room, session) => {
      if (room.type !== 'subgroup')
        throw new NotFoundException('Subgroup not found');
      this.requireEnrollment(studentId, room.courseId);
      await this.requireParentMembership(room, studentId, session);
      await this.joinMembership(room, studentId, session);
      return room;
    });
  }

  async validateRoomAccess(
    studentId: string,
    roomId: string,
    session?: ClientSession,
    roles: string[] = ['student'],
  ) {
    const room = await this.getRoom(roomId, session);
    await this.memberState(room, studentId, session, roles);
    return room;
  }

  async memberState(
    room: RoomDocument,
    studentId: string,
    session?: ClientSession,
    roles: string[] = ['student'],
  ) {
    const membership = await this.membershipModel
      .findOne(
        {
          roomId: room._id,
          studentId,
        },
        null,
        { session },
      )
      .exec();
    if (!roles.includes('admin') && !membership?.grantedBy) {
      if (!roles.includes('student'))
        throw new ForbiddenException('You are not a member of this room');
      this.requireEnrollment(studentId, room.courseId);
      await this.requireParentMembership(room, studentId, session);
      if (!membership)
        throw new ForbiddenException('You are not a member of this room');
    }
    return {
      muted: membership?.muted === true,
      displayName: membership?.displayName,
    };
  }

  grantRoomAccess(roomId: string, adminId: string, account: AuthAccount) {
    return this.withRoomWrite(roomId, async (room, session) => {
      const member = { roomId: room._id, studentId: account.id };
      const existing = await this.membershipModel
        .findOne(member, null, { session })
        .exec();
      if (existing?.grantedBy)
        throw new ConflictException('This account already has a room grant');
      return this.recordRoomGrant(
        room,
        account.id,
        adminId,
        account.name,
        session,
      );
    });
  }

  private async recordRoomGrant(
    room: RoomDocument,
    studentId: string,
    adminId: string,
    displayName: string | undefined,
    session: ClientSession,
  ) {
    const grantedAt = new Date();
    const grant = { grantedBy: adminId, grantedAt };
    await this.membershipModel.updateOne(
      { roomId: room._id, studentId },
      {
        $set: { ...grant, ...(displayName ? { displayName } : {}) },
        $setOnInsert: { joinedAt: grantedAt },
      },
      { upsert: true, session },
    );
    await this.grantModel.create(
      [{ roomId: room._id, accountId: studentId, ...grant }],
      { session },
    );
    return { roomId: String(room._id), studentId, displayName, ...grant };
  }

  // Every write that can introduce dependent records or change write access
  // conflicts with course deletion on the same parent document.
  withRoomWrite<T>(
    roomId: string,
    work: (room: RoomDocument, session: ClientSession) => Promise<T>,
  ) {
    return this.connection.transaction(async (session) => {
      const room = await this.getRoom(roomId, session);
      await this.lockCourse(room, session);
      return work(room, session);
    });
  }

  getAdminRooms() {
    return this.roomModel.find().sort({ courseId: 1, type: 1, name: 1 }).exec();
  }

  async createCourseRoom(adminId: string, dto: CreateCourseRoomDto) {
    try {
      return await this.roomModel.create({
        courseId: dto.courseId,
        name: dto.name,
        description: dto.description ?? '',
        type: 'course',
        createdBy: adminId,
      });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        throw new ConflictException('A room already exists for this course');
      }
      throw error;
    }
  }

  async editCourseRoom(
    roomId: string,
    dto: EditCourseRoomDto,
    type: 'course' | 'subgroup' = 'course',
  ) {
    this.checkId(roomId);
    const { name, description } = dto;
    if (name === undefined && description === undefined) {
      throw new BadRequestException('Provide a room name or description');
    }
    const changes = {
      ...(name === undefined ? {} : { name }),
      ...(description === undefined ? {} : { description }),
    };
    const room = await this.roomModel
      .findOneAndUpdate(
        { _id: roomId, type },
        { $set: changes },
        { returnDocument: 'after', runValidators: true },
      )
      .exec();
    if (!room)
      throw new NotFoundException(
        type === 'course' ? 'Course room not found' : 'Subgroup not found',
      );
    return room;
  }

  async deleteCourseRoom(roomId: string) {
    this.checkId(roomId);
    return this.connection.transaction(async (session) => {
      const parent = await this.roomModel
        .findOneAndDelete({ _id: roomId, type: 'course' }, { session })
        .exec();
      if (!parent) throw new NotFoundException('Course room not found');
      const roomIds = await this.roomTreeIds(parent, session);
      const deleted = await this.deleteRoomContent(roomIds, session);
      await this.roomModel.deleteMany(
        { _id: { $in: roomIds.slice(1) } },
        { session },
      );
      const pending = { parentRoomId: parent._id, status: 'pending' as const };
      const canceled = await this.subgroupRequests
        .find(pending, { studentId: 1 }, { session })
        .exec();
      const rejectionReason = 'The parent course room was deleted.';
      if (canceled.length) {
        await this.subgroupRequests.updateMany(
          pending,
          { $set: { status: 'rejected', rejectionReason } },
          { session },
        );
      }
      return {
        ...deleted,
        canceledRequests: canceled.map(({ _id, studentId }) => ({
          _id: String(_id),
          studentId,
          status: 'rejected' as const,
        })),
      };
    });
  }

  deleteSubgroup(roomId: string) {
    return this.withRoomWrite(roomId, async (room, session) => {
      if (room.type !== 'subgroup')
        throw new NotFoundException('Subgroup not found');
      await this.roomModel.deleteOne(
        { _id: room._id, type: 'subgroup' },
        { session },
      );
      return {
        ...(await this.deleteRoomContent([room._id], session)),
        parentRoomId: room.parentRoomId,
      };
    });
  }

  private async deleteRoomContent(
    roomIds: RoomDocument['_id'][],
    session: ClientSession,
  ) {
    const filter = { roomId: { $in: roomIds } };
    const affected = await this.membershipModel
      .find(filter, { roomId: 1, studentId: 1 }, { session })
      .exec();
    await this.messageModel.deleteMany(filter, { session });
    await this.membershipModel.deleteMany(filter, { session });
    return {
      roomIds: roomIds.map(String),
      memberships: affected.map(({ roomId, studentId }) => ({
        roomId: String(roomId),
        studentId,
      })),
    };
  }

  async getRoomMembers(roomId: string) {
    const room = await this.getRoom(roomId);
    const memberships = await this.membershipModel
      .find({ roomId: room._id })
      .sort({ joinedAt: 1, _id: 1 })
      .exec();
    return memberships.map(({ studentId, joinedAt, muted, displayName }) => ({
      studentId,
      joinedAt,
      muted: muted === true,
      displayName,
    }));
  }

  setMuted(roomId: string, studentId: string, muted: boolean) {
    return this.withRoomWrite(roomId, async (room, session) => {
      const membership = await this.membershipModel
        .findOneAndUpdate(
          { roomId: room._id, studentId },
          { $set: { muted } },
          { session, returnDocument: 'after' },
        )
        .exec();
      if (!membership) throw new NotFoundException('Room member not found');
      return { roomId: room._id.toString(), studentId, muted };
    });
  }

  kickMember(
    roomId: string,
    studentId: string,
    beforeCommit?: (roomIds: string[]) => Promise<void>,
  ) {
    return this.withRoomWrite(roomId, async (room, session) => {
      const membership = await this.membershipModel
        .findOneAndDelete({ roomId: room._id, studentId }, { session })
        .exec();
      if (!membership) throw new NotFoundException('Room member not found');
      const roomIds = await this.roomTreeIds(room, session);
      await this.membershipModel.deleteMany(
        { roomId: { $in: roomIds.slice(1) }, studentId },
        { session },
      );
      const affectedIds = roomIds.map(String);
      await beforeCommit?.(affectedIds);
      return { roomIds: affectedIds, studentId };
    });
  }

  async getRoom(roomId: string, session?: ClientSession) {
    this.checkId(roomId);
    const room = await this.roomModel
      .findById(roomId, null, { session })
      .exec();
    if (!room) throw new NotFoundException('Room not found');
    return room;
  }

  private checkId(roomId: string) {
    if (!isObjectIdOrHexString(roomId))
      throw new BadRequestException('Invalid room ID');
  }

  private requireEnrollment(studentId: string, courseId: string) {
    if (!this.coursesService.hasCourseAccess(studentId, courseId)) {
      throw new ForbiddenException('You are not enrolled in this course');
    }
  }

  private async requireParentMembership(
    room: RoomDocument,
    studentId: string,
    session?: ClientSession,
  ) {
    if (room.type !== 'subgroup') return;
    if (!room.parentRoomId || !isObjectIdOrHexString(room.parentRoomId)) {
      throw new NotFoundException('Parent course room not found');
    }
    const parent = await this.roomModel
      .exists({
        _id: room.parentRoomId,
        type: 'course',
        courseId: room.courseId,
      })
      .session(session ?? null);
    if (!parent) throw new NotFoundException('Parent course room not found');
    const parentMembership = await this.membershipModel
      .exists({ roomId: room.parentRoomId, studentId })
      .session(session ?? null);
    if (!parentMembership)
      throw new ForbiddenException('You must join the course room first');
  }

  private joinMembership(
    room: RoomDocument,
    studentId: string,
    session: ClientSession,
  ) {
    return this.membershipModel.updateOne(
      { roomId: room._id, studentId },
      { $setOnInsert: { roomId: room._id, studentId, joinedAt: new Date() } },
      { upsert: true, session },
    );
  }

  private async lockCourse(room: RoomDocument, session: ClientSession) {
    const parent = room.type === 'course' ? room._id : room.parentRoomId;
    if (!parent || !isObjectIdOrHexString(parent))
      throw new NotFoundException('Parent course room not found');
    const result = await this.roomModel.updateOne(
      { _id: parent, type: 'course', courseId: room.courseId },
      { $inc: { __v: 1 } },
      { session, timestamps: false },
    );
    if (!result.matchedCount)
      throw new NotFoundException('Course room not found');
  }

  private async roomTreeIds(room: RoomDocument, session: ClientSession) {
    if (room.type !== 'course') return [room._id];
    const subgroups = await this.roomModel
      .find(
        {
          parentRoomId: room._id.toString(),
          type: 'subgroup',
        },
        { _id: 1 },
        { session },
      )
      .exec();
    return [room._id, ...subgroups.map(({ _id }) => _id)];
  }
}
