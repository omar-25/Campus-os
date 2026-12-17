import { ConfigService } from '@nestjs/config';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { CoursesService } from '../courses/courses.service.js';
import { Message } from '../messages/schemas/message.schema.js';
import { RoomsService } from './rooms.service.js';
import { Membership } from './schemas/membership.schema.js';
import { Room } from './schemas/room.schema.js';
import { RoomGrant } from './schemas/room-grant.schema.js';
import { SubgroupRequest } from './schemas/subgroup-request.schema.js';

describe('RoomsService', () => {
  let service: RoomsService;
  const session = { transaction: true };
  const studentId = 'ST001';
  const grantedStudent = 'granted-student';
  const course = {
    _id: new Types.ObjectId(),
    courseId: 'CS425',
    type: 'course',
  };
  const courseId = String(course._id);
  const dto = { parentRoomId: courseId, name: 'Study group' };
  const subgroup = {
    _id: new Types.ObjectId(),
    courseId: course.courseId,
    type: 'subgroup',
    ...dto,
  };
  const subgroupId = String(subgroup._id);
  const rooms = {
    find: vi.fn(),
    findOne: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
    deleteMany: vi.fn(),
    deleteOne: vi.fn(),
    exists: vi.fn(),
    updateOne: vi.fn(),
    findOneAndUpdate: vi.fn(),
    findOneAndDelete: vi.fn(),
  };
  const memberships = {
    find: vi.fn(),
    exists: vi.fn(),
    findOne: vi.fn(),
    updateOne: vi.fn(),
    deleteMany: vi.fn(),
    findOneAndUpdate: vi.fn(),
    findOneAndDelete: vi.fn(),
  };
  const messages = { deleteMany: vi.fn() };
  const grants = { create: vi.fn() };
  const requests = {
    create: vi.fn(),
    find: vi.fn(),
    findById: vi.fn(),
    findOneAndUpdate: vi.fn(),
    updateMany: vi.fn(),
  };
  const requestId = new Types.ObjectId();
  const pending = {
    _id: requestId,
    parentRoomId: course._id,
    courseId: course.courseId,
    studentId,
    name: dto.name,
    description: 'Study sessions',
    status: 'pending',
  };
  const transaction = vi.fn();

  beforeEach(async () => {
    vi.resetAllMocks();
    transaction.mockImplementation((work) => work(session));
    rooms.findOne.mockReturnValue(query(course));
    rooms.findById.mockImplementation((id: string) =>
      query(id === subgroupId ? subgroup : course),
    );
    rooms.exists.mockReturnValue(query(true));
    rooms.updateOne.mockResolvedValue({ matchedCount: 1 });
    memberships.exists.mockReturnValue(query(true));
    memberships.findOne.mockReturnValue(query({ muted: false }));
    requests.find.mockReturnValue(query([]));
    const module = await Test.createTestingModule({
      providers: [
        RoomsService,
        CoursesService,
        {
          provide: ConfigService,
          useValue: new ConfigService({ NODE_ENV: 'test' }),
        },
        { provide: getConnectionToken(), useValue: { transaction } },
        { provide: getModelToken(Room.name), useValue: rooms },
        { provide: getModelToken(Membership.name), useValue: memberships },
        { provide: getModelToken(Message.name), useValue: messages },
        { provide: getModelToken(RoomGrant.name), useValue: grants },
        { provide: getModelToken(SubgroupRequest.name), useValue: requests },
      ],
    }).compile();
    service = module.get(RoomsService);
  });

  it('grants one room to a verified account and audits the grant in the same transaction', async () => {
    const account = {
      id: new Types.ObjectId().toHexString(),
      name: 'Verified Member',
      email: 'member@example.com',
    };
    const member = { roomId: subgroup._id, studentId: account.id };
    const audit = {
      roomId: subgroup._id,
      accountId: account.id,
      grantedBy: 'admin-id',
      grantedAt: expect.any(Date),
    };
    await expect(
      service.grantRoomAccess(subgroupId, 'admin-id', account),
    ).resolves.toMatchObject({
      roomId: subgroupId,
      studentId: account.id,
      displayName: account.name,
      grantedBy: 'admin-id',
    });
    expect(grants.create).toHaveBeenCalledExactlyOnceWith([audit], { session });
    expect(memberships.updateOne).toHaveBeenCalledExactlyOnceWith(
      member,
      {
        $set: {
          displayName: account.name,
          grantedBy: 'admin-id',
          grantedAt: expect.any(Date),
        },
        $setOnInsert: { joinedAt: expect.any(Date) },
      },
      { upsert: true, session },
    );
    memberships.findOne.mockReturnValue(
      query({ muted: false, grantedBy: 'admin-id', displayName: account.name }),
    );
    await expect(
      service.memberState(subgroup as never, account.id, undefined, ['staff']),
    ).resolves.toEqual({ muted: false, displayName: account.name });
    await expect(
      service.grantRoomAccess(subgroupId, 'admin-id', account),
    ).rejects.toThrow('already has a room grant');
    expect(grants.create).toHaveBeenCalledOnce();
    await expect(
      service.joinCourseRoom(account.id, course.courseId),
    ).rejects.toThrow('not enrolled');
  });

  it('lists an explicit subgroup grant without exposing other rooms', async () => {
    const membershipsForAccount = [
      { roomId: subgroup._id, grantedBy: 'admin-id' },
      { roomId: course._id },
    ];
    memberships.find.mockReturnValue(query(membershipsForAccount));
    rooms.find.mockReturnValue(query([subgroup]));
    await expect(service.getMyRooms('account-id', ['staff'])).resolves.toEqual([
      subgroup,
    ]);
    expect(rooms.find).toHaveBeenCalledExactlyOnceWith({
      _id: { $in: [subgroup._id, course._id] },
      $or: [{ courseId: { $in: [] } }, { _id: { $in: [subgroup._id] } }],
    });
  });

  it('joins an existing course room through a single membership upsert', async () => {
    await expect(
      service.joinCourseRoom(studentId, course.courseId),
    ).resolves.toEqual(course);
    expect(rooms.findOne).toHaveBeenCalledWith(
      { type: 'course', courseId: 'CS425' },
      null,
      { session },
    );
    expect(rooms.findOneAndUpdate).not.toHaveBeenCalled();
    expectMembershipUpsert(course._id);
  });

  it('never creates a missing or deleted room when a student joins', async () => {
    rooms.findOne.mockReturnValue(query(null));
    await expect(
      service.joinCourseRoom(studentId, course.courseId),
    ).rejects.toThrow('Course room not found');
    expect(rooms.create).not.toHaveBeenCalled();
    expect(rooms.updateOne).not.toHaveBeenCalled();
    expect(memberships.updateOne).not.toHaveBeenCalled();
  });

  it('rejects student joins before writing if the student is not enrolled', async () => {
    await expect(service.joinCourseRoom('ST003', 'CS425')).rejects.toThrow(
      'You are not enrolled',
    );
    expect(transaction).not.toHaveBeenCalled();
    expect(memberships.updateOne).not.toHaveBeenCalled();
  });

  it('lists existing course rooms by enrollment and joined rooms by membership', async () => {
    memberships.find.mockReturnValue(query([{ roomId: course._id }]));
    rooms.find.mockReturnValue(query([course]));
    const courseScope = { $in: ['CS425', 'CS455', 'CS489'] };
    await expect(service.getAvailableRooms(studentId)).resolves.toEqual([
      course,
    ]);
    expect(rooms.find).toHaveBeenCalledWith({
      type: 'course',
      courseId: courseScope,
    });
    await expect(service.getMyRooms(studentId)).resolves.toEqual([course]);
    expect(rooms.find).toHaveBeenCalledWith({
      _id: { $in: [course._id] },
      courseId: courseScope,
    });
  });

  it('stores a pending request without creating a room or a membership', async () => {
    requests.create.mockResolvedValue([pending]);
    await expect(
      service.requestSubgroup(studentId, {
        ...dto,
        description: pending.description,
      }),
    ).resolves.toEqual(pending);
    const { _id, ...fields } = pending;
    expect(requests.create).toHaveBeenCalledExactlyOnceWith([fields], {
      session,
    });
    expect(rooms.create).not.toHaveBeenCalled();
    expect(memberships.updateOne).not.toHaveBeenCalled();
    await service.getMySubgroupRequests(studentId);
    expect(requests.find).toHaveBeenCalledExactlyOnceWith({ studentId });
  });

  it('accepts a request from a non-enrolled student with a grant on the parent course', async () => {
    const grantedRequest = { ...pending, studentId: grantedStudent };
    memberships.findOne.mockReturnValue(
      query({ muted: false, grantedBy: 'course-admin' }),
    );
    requests.create.mockResolvedValue([grantedRequest]);

    await expect(service.requestSubgroup(grantedStudent, dto)).resolves.toEqual(
      grantedRequest,
    );
    expect(memberships.findOne).toHaveBeenCalledExactlyOnceWith(
      { roomId: course._id, studentId: grantedStudent },
      null,
      { session },
    );
    expect(requests.create).toHaveBeenCalledExactlyOnceWith(
      [
        expect.objectContaining({
          parentRoomId: course._id,
          studentId: grantedStudent,
          status: 'pending',
        }),
      ],
      { session },
    );
    expect(rooms.create).not.toHaveBeenCalled();
    expect(memberships.updateOne).not.toHaveBeenCalled();
  });

  it('rejects a non-enrolled student whose membership lacks a grant', async () => {
    await expect(service.requestSubgroup(grantedStudent, dto)).rejects.toThrow(
      'not enrolled',
    );
    expect(requests.create).not.toHaveBeenCalled();
  });

  it('approves a request once and creates the subgroup and membership in the same transaction', async () => {
    requests.findById.mockReturnValueOnce(query(pending));
    const approved = { ...pending, status: 'approved', save: vi.fn() };
    requests.findOneAndUpdate.mockReturnValueOnce(query(approved));
    rooms.create.mockResolvedValue([subgroup]);
    await expect(
      service.approveSubgroupRequest(String(requestId), 'ADMIN'),
    ).resolves.toMatchObject({
      status: 'approved',
      subgroupId: subgroup._id,
    });
    expect(requests.findOneAndUpdate).toHaveBeenCalledExactlyOnceWith(
      { _id: String(requestId), status: 'pending' },
      { $set: { status: 'approved', reviewedBy: 'ADMIN' } },
      { session, returnDocument: 'after' },
    );
    expect(rooms.create).toHaveBeenCalledExactlyOnceWith(
      [
        {
          ...dto,
          description: pending.description,
          courseId: 'CS425',
          type: 'subgroup',
          createdBy: studentId,
        },
      ],
      { session },
    );
    expectMembershipUpsert(subgroup._id);
    expect(approved.save).toHaveBeenCalledExactlyOnceWith({ session });
    requests.findById.mockReturnValue(query(approved));
    await expect(
      service.approveSubgroupRequest(String(requestId), 'ADMIN2'),
    ).rejects.toThrow('already resolved');
    expect(rooms.create).toHaveBeenCalledOnce();
  });

  it('does not create a duplicate when another decision claims the request first', async () => {
    requests.findById
      .mockReturnValueOnce(query(pending))
      .mockReturnValueOnce(query({ ...pending, status: 'rejected' }));
    requests.findOneAndUpdate.mockReturnValueOnce(query(null));
    await expect(
      service.approveSubgroupRequest(String(requestId), 'ADMIN'),
    ).rejects.toThrow('already resolved');
    expect(rooms.create).not.toHaveBeenCalled();
    expect(memberships.updateOne).not.toHaveBeenCalled();
  });

  it('records a grant for the approved subgroup so a granted requester can open it', async () => {
    const grantedRequest = { ...pending, studentId: grantedStudent };
    requests.findById.mockReturnValueOnce(query(grantedRequest));
    requests.findOneAndUpdate.mockReturnValueOnce(
      query({ ...grantedRequest, status: 'approved', save: vi.fn() }),
    );
    memberships.findOne.mockReturnValueOnce(
      query({ grantedBy: 'course-admin', displayName: 'Verified Member' }),
    );
    rooms.create.mockResolvedValue([subgroup]);

    await expect(
      service.approveSubgroupRequest(String(requestId), 'review-admin'),
    ).resolves.toMatchObject({
      status: 'approved',
      subgroupId: subgroup._id,
    });
    const grant = { grantedBy: 'review-admin', grantedAt: expect.any(Date) };
    expect(grants.create).toHaveBeenCalledExactlyOnceWith(
      [{ roomId: subgroup._id, accountId: grantedStudent, ...grant }],
      { session },
    );
    expect(memberships.updateOne).toHaveBeenCalledExactlyOnceWith(
      { roomId: subgroup._id, studentId: grantedStudent },
      {
        $set: { ...grant, displayName: 'Verified Member' },
        $setOnInsert: { joinedAt: expect.any(Date) },
      },
      { upsert: true, session },
    );

    const [memberScope, membershipWrite] = memberships.updateOne.mock.calls[0];
    memberships.findOne.mockImplementation(({ roomId, studentId: subject }) =>
      query(
        roomId.equals(memberScope.roomId) && subject === memberScope.studentId
          ? membershipWrite.$set
          : null,
      ),
    );
    await expect(
      service.validateRoomAccess(grantedStudent, subgroupId),
    ).resolves.toEqual(subgroup);
    await expect(
      service.joinSubgroup(grantedStudent, subgroupId),
    ).rejects.toThrow('not enrolled');
  });

  it('rechecks the requester’s membership before approving', async () => {
    requests.findById.mockReturnValueOnce(query(pending));
    requests.findOneAndUpdate.mockReturnValueOnce(
      query({ ...pending, status: 'approved' }),
    );
    memberships.findOne.mockReturnValue(query(null));
    await expect(
      service.approveSubgroupRequest(String(requestId), 'ADMIN'),
    ).rejects.toThrow('not a member');
    expect(rooms.create).not.toHaveBeenCalled();
    expect(memberships.updateOne).not.toHaveBeenCalled();
  });

  it('blocks approval after the requester loses their parent-room grant', async () => {
    const grantedRequest = { ...pending, studentId: grantedStudent };
    requests.findById.mockReturnValueOnce(query(grantedRequest));
    requests.findOneAndUpdate.mockReturnValueOnce(
      query({ ...grantedRequest, status: 'approved' }),
    );
    memberships.findOne.mockReturnValue(query(null));
    await expect(
      service.approveSubgroupRequest(String(requestId), 'review-admin'),
    ).rejects.toThrow('not enrolled');
    expect(rooms.create).not.toHaveBeenCalled();
    expect(grants.create).not.toHaveBeenCalled();
    expect(memberships.updateOne).not.toHaveBeenCalled();
  });

  it('rejects a pending request with a reason and does not create a room', async () => {
    const rejected = {
      ...pending,
      status: 'rejected',
      rejectionReason: 'An equivalent group exists',
    };
    requests.findOneAndUpdate.mockReturnValueOnce(query(rejected));
    await expect(
      service.rejectSubgroupRequest(
        String(requestId),
        'ADMIN',
        rejected.rejectionReason,
      ),
    ).resolves.toEqual(rejected);
    expect(requests.findOneAndUpdate).toHaveBeenCalledExactlyOnceWith(
      { _id: String(requestId), status: 'pending' },
      {
        $set: {
          status: 'rejected',
          reviewedBy: 'ADMIN',
          rejectionReason: rejected.rejectionReason,
        },
      },
      { session: undefined, returnDocument: 'after' },
    );
    expect(rooms.create).not.toHaveBeenCalled();
    expect(memberships.updateOne).not.toHaveBeenCalled();
  });

  it('creates an admin-managed subgroup only under a course room', async () => {
    rooms.create.mockResolvedValue([subgroup]);
    await expect(service.createAdminSubgroup('ADMIN', dto)).resolves.toEqual(
      subgroup,
    );
    await expect(
      service.createAdminSubgroup('ADMIN', {
        ...dto,
        parentRoomId: subgroupId,
      }),
    ).rejects.toThrow('Parent course room not found');
    expect(rooms.create).toHaveBeenCalledExactlyOnceWith(
      [
        {
          ...dto,
          description: '',
          courseId: 'CS425',
          type: 'subgroup',
          createdBy: 'ADMIN',
        },
      ],
      { session },
    );
    expect(memberships.updateOne).not.toHaveBeenCalled();
    expect(requests.create).not.toHaveBeenCalled();
  });

  it('blocks subgroup requests, listing and joining without parent membership', async () => {
    memberships.findOne.mockReturnValue(query(null));
    memberships.exists.mockReturnValue(query(false));
    await expect(service.requestSubgroup(studentId, dto)).rejects.toThrow(
      'not a member',
    );
    await expect(service.getSubgroups(studentId, courseId)).rejects.toThrow(
      'not a member',
    );
    await expect(service.joinSubgroup(studentId, subgroupId)).rejects.toThrow(
      'join the course room first',
    );
    expect(rooms.create).not.toHaveBeenCalled();
    expect(requests.create).not.toHaveBeenCalled();
    expect(memberships.updateOne).not.toHaveBeenCalled();
  });

  it('discovers a course’s subgroups and upserts membership for an authorized student', async () => {
    rooms.find.mockReturnValue(query([subgroup]));
    await expect(service.getSubgroups(studentId, courseId)).resolves.toEqual([
      subgroup,
    ]);
    expect(rooms.find).toHaveBeenCalledWith({
      parentRoomId: courseId,
      type: 'subgroup',
    });
    await expect(service.joinSubgroup(studentId, subgroupId)).resolves.toEqual(
      subgroup,
    );
    expectMembershipUpsert(subgroup._id);
  });

  it('rejects message access when an enrolled student has no membership', async () => {
    memberships.findOne.mockReturnValue(query(null));
    await expect(
      service.validateRoomAccess(studentId, courseId),
    ).rejects.toThrow('not a member');
  });

  it('creates, edits and rejects duplicate admin-managed course rooms', async () => {
    const dto = {
      courseId: 'CS425',
      name: 'Course room',
      description: 'Announcements and questions',
    };
    rooms.create.mockResolvedValue({ ...course, ...dto });
    await expect(
      service.createCourseRoom('admin-id', dto),
    ).resolves.toMatchObject(dto);
    expect(rooms.create).toHaveBeenCalledWith({
      ...dto,
      type: 'course',
      createdBy: 'admin-id',
    });
    rooms.findOneAndUpdate.mockReturnValue(
      query({ ...course, name: 'Renamed' }),
    );
    await expect(
      service.editCourseRoom(courseId, { name: 'Renamed' }),
    ).resolves.toMatchObject({ name: 'Renamed' });
    expect(rooms.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: courseId, type: 'course' },
      { $set: { name: 'Renamed' } },
      { returnDocument: 'after', runValidators: true },
    );
    rooms.create.mockRejectedValue(
      Object.assign(new Error('duplicate'), { code: 11000 }),
    );
    await expect(service.createCourseRoom('admin-id', dto)).rejects.toThrow(
      'already exists',
    );
  });

  it('sets member mute status without revoking read access', async () => {
    memberships.findOneAndUpdate.mockReturnValue(
      query({ studentId, muted: true }),
    );
    await expect(service.setMuted(courseId, studentId, true)).resolves.toEqual({
      roomId: courseId,
      studentId,
      muted: true,
    });
    expect(memberships.findOneAndUpdate).toHaveBeenCalledWith(
      { roomId: course._id, studentId },
      { $set: { muted: true } },
      { session, returnDocument: 'after' },
    );
    memberships.findOne.mockReturnValue(query({ muted: true }));
    await expect(
      service.memberState(course as never, studentId),
    ).resolves.toEqual({ muted: true });
    await expect(
      service.validateRoomAccess(studentId, courseId),
    ).resolves.toEqual(course);
    await expect(
      service.setMuted(courseId, studentId, false),
    ).resolves.toMatchObject({ muted: false });
  });

  it('kicks a course member from the course and its subgroups and still allows rejoining', async () => {
    memberships.findOneAndDelete.mockReturnValue(query({ studentId }));
    rooms.find.mockReturnValue(query([subgroup]));
    const beforeCommit = vi.fn();
    transaction.mockImplementationOnce(async (work) => {
      const result = await work(session);
      expect(beforeCommit).toHaveBeenCalledExactlyOnceWith([
        courseId,
        subgroupId,
      ]);
      return result;
    });
    await expect(
      service.kickMember(courseId, studentId, beforeCommit),
    ).resolves.toEqual({
      studentId,
      roomIds: [courseId, subgroupId],
    });
    expect(memberships.deleteMany).toHaveBeenCalledWith(
      { roomId: { $in: [subgroup._id] }, studentId },
      { session },
    );
    memberships.findOne.mockReturnValue(query(null));
    await expect(
      service.validateRoomAccess(studentId, courseId),
    ).rejects.toThrow('not a member');
    await expect(service.joinCourseRoom(studentId, 'CS425')).resolves.toEqual(
      course,
    );
    expectMembershipUpsert(course._id);
  });

  it('cascades a course deletion through messages, memberships, and subgroups in one session', async () => {
    rooms.findOneAndDelete.mockReturnValue(query(course));
    rooms.find.mockReturnValue(query([subgroup]));
    requests.find.mockReturnValue(query([pending]));
    memberships.find.mockReturnValue(
      query([{ roomId: subgroup._id, studentId }]),
    );
    await expect(service.deleteCourseRoom(courseId)).resolves.toEqual({
      roomIds: [courseId, subgroupId],
      memberships: [{ roomId: subgroupId, studentId }],
      canceledRequests: [
        { _id: String(requestId), studentId, status: 'rejected' },
      ],
    });
    expect(transaction).toHaveBeenCalledOnce();
    expect(rooms.findOneAndDelete).toHaveBeenCalledWith(
      { _id: courseId, type: 'course' },
      { session },
    );
    const filter = { roomId: { $in: [course._id, subgroup._id] } };
    expect(messages.deleteMany).toHaveBeenCalledWith(filter, { session });
    expect(memberships.deleteMany).toHaveBeenCalledWith(filter, { session });
    expect(rooms.deleteMany).toHaveBeenCalledWith(
      { _id: { $in: [subgroup._id] } },
      { session },
    );
    expect(requests.updateMany).toHaveBeenCalledExactlyOnceWith(
      { parentRoomId: course._id, status: 'pending' },
      {
        $set: {
          status: 'rejected',
          rejectionReason: 'The parent course room was deleted.',
        },
      },
      { session },
    );
  });

  it('deletes only the selected subgroup and its dependent records', async () => {
    memberships.find.mockReturnValue(
      query([{ roomId: subgroup._id, studentId }]),
    );
    await expect(service.deleteSubgroup(subgroupId)).resolves.toEqual({
      roomIds: [subgroupId],
      memberships: [{ roomId: subgroupId, studentId }],
      parentRoomId: courseId,
    });
    expect(rooms.deleteOne).toHaveBeenCalledExactlyOnceWith(
      { _id: subgroup._id, type: 'subgroup' },
      { session },
    );
    expect(messages.deleteMany).toHaveBeenCalledExactlyOnceWith(
      { roomId: { $in: [subgroup._id] } },
      { session },
    );
    expect(memberships.deleteMany).toHaveBeenCalledExactlyOnceWith(
      { roomId: { $in: [subgroup._id] } },
      { session },
    );
    expect(rooms.findOneAndDelete).not.toHaveBeenCalled();
  });

  it('does not clean up unrelated records if a course cannot be deleted', async () => {
    rooms.findOneAndDelete.mockReturnValue(query(null));
    await expect(service.deleteCourseRoom(courseId)).rejects.toThrow(
      'Course room not found',
    );
    expect(messages.deleteMany).not.toHaveBeenCalled();
    expect(memberships.deleteMany).not.toHaveBeenCalled();
  });

  function query<T>(result: T) {
    const value = {
      exec: async () => result,
      sort: () => value,
      session: async () => result,
    };
    return value;
  }

  function expectMembershipUpsert(roomId: Types.ObjectId) {
    expect(memberships.updateOne).toHaveBeenCalledExactlyOnceWith(
      { roomId, studentId },
      { $setOnInsert: { roomId, studentId, joinedAt: expect.any(Date) } },
      { upsert: true, session },
    );
  }
});
