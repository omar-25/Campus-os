import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { CoursesService } from '../courses/courses.service.js';
import { RoomsService } from './rooms.service.js';
import { Membership } from './schemas/membership.schema.js';
import { Room } from './schemas/room.schema.js';

describe('RoomsService', () => {
  let service: RoomsService;
  const studentId = 'ST001';
  const course = {
    _id: new Types.ObjectId(),
    courseId: 'CS425',
    type: 'course',
  };
  const dto = { parentRoomId: course._id.toString(), name: 'Study group' };
  const subgroup = {
    _id: new Types.ObjectId(),
    courseId: course.courseId,
    type: 'subgroup',
    ...dto,
  };
  const roomModel = {
    find: vi.fn(),
    findOne: vi.fn(),
    findOneAndUpdate: vi.fn(),
    findById: vi.fn(),
    create: vi.fn(),
  };
  const membershipModel = {
    find: vi.fn(),
    exists: vi.fn(),
    create: vi.fn(),
    updateOne: vi.fn(),
  };

  beforeEach(async () => {
    vi.resetAllMocks();
    roomModel.findOne.mockImplementation(({ type }) =>
      query(type === 'course' ? course : subgroup),
    );
    membershipModel.exists.mockResolvedValue(true);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RoomsService,
        CoursesService,
        { provide: getModelToken(Room.name), useValue: roomModel },
        { provide: getModelToken(Membership.name), useValue: membershipModel },
      ],
    }).compile();

    service = module.get<RoomsService>(RoomsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('upserts one course room and one membership for an enrolled student', async () => {
    roomModel.findOneAndUpdate.mockReturnValue(query(course));

    await expect(
      service.joinCourseRoom(studentId, course.courseId),
    ).resolves.toEqual(course);
    expect(roomModel.findOneAndUpdate).toHaveBeenCalledExactlyOnceWith(
      { courseId: course.courseId, type: 'course' },
      {
        $setOnInsert: {
          name: 'CS425 Chat',
          courseId: course.courseId,
          type: 'course',
          parentRoomId: null,
          createdBy: studentId,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    expectMembershipUpsert(course._id, studentId);
  });

  it('denies course joins before writing anything for an unenrolled student', async () => {
    await expect(
      service.joinCourseRoom('ST003', course.courseId),
    ).rejects.toThrow('You are not enrolled in this course');
    expect(roomModel.findOneAndUpdate).not.toHaveBeenCalled();
    expect(membershipModel.updateOne).not.toHaveBeenCalled();
  });

  it('lists only the student’s joined rooms in courses they still have access to', async () => {
    membershipModel.find.mockReturnValue(query([{ roomId: course._id }]));
    roomModel.find.mockReturnValue(query([course]));

    await expect(service.getMyRooms(studentId)).resolves.toEqual([course]);
    expect(membershipModel.find).toHaveBeenCalledExactlyOnceWith({ studentId });
    expect(roomModel.find).toHaveBeenCalledExactlyOnceWith({
      _id: { $in: [course._id] },
      courseId: { $in: ['CS425', 'CS455', 'CS489'] },
    });
  });

  it('creates a subgroup and makes the creator a member', async () => {
    roomModel.create.mockResolvedValue(subgroup);

    await expect(service.createSubgroup(studentId, dto)).resolves.toEqual(
      subgroup,
    );
    expect(roomModel.create).toHaveBeenCalledExactlyOnceWith({
      ...dto,
      courseId: course.courseId,
      type: 'subgroup',
      createdBy: studentId,
    });
    expect(membershipModel.create).toHaveBeenCalledExactlyOnceWith({
      roomId: subgroup._id,
      studentId,
      joinedAt: expect.any(Date),
    });
  });

  it('blocks subgroup creation, discovery, and joining without parent membership', async () => {
    membershipModel.exists.mockResolvedValue(false);
    const blocked = 'You must join the course room first';

    await expect(service.createSubgroup(studentId, dto)).rejects.toThrow(
      blocked,
    );
    await expect(
      service.getSubgroups(studentId, dto.parentRoomId),
    ).rejects.toThrow(blocked);
    await expect(
      service.joinSubgroup(studentId, String(subgroup._id)),
    ).rejects.toThrow(blocked);
    expect(roomModel.create).not.toHaveBeenCalled();
    expect(roomModel.find).not.toHaveBeenCalled();
    expect(membershipModel.updateOne).not.toHaveBeenCalled();
  });

  it('discovers only subgroups of the requested course room', async () => {
    roomModel.find.mockReturnValue(query([subgroup]));

    await expect(
      service.getSubgroups(studentId, dto.parentRoomId),
    ).resolves.toEqual([subgroup]);
    expect(roomModel.find).toHaveBeenCalledExactlyOnceWith({
      parentRoomId: dto.parentRoomId,
      type: 'subgroup',
    });
  });

  it('upserts a membership when a parent room member joins a subgroup', async () => {
    await expect(
      service.joinSubgroup(studentId, String(subgroup._id)),
    ).resolves.toEqual(subgroup);
    expect(membershipModel.exists).toHaveBeenCalledExactlyOnceWith({
      roomId: course._id,
      studentId,
    });
    expectMembershipUpsert(subgroup._id, studentId);
  });

  it('denies message room access to enrolled students who have not joined the room', async () => {
    roomModel.findById.mockReturnValue(query(subgroup));
    membershipModel.exists.mockResolvedValue(false);

    await expect(
      service.validateRoomAccess('ST002', String(subgroup._id)),
    ).rejects.toThrow(ForbiddenException);
    expect(membershipModel.exists).toHaveBeenCalledExactlyOnceWith({
      roomId: subgroup._id,
      studentId: 'ST002',
    });
  });

  function query<T>(result: T) {
    return { exec: async () => result };
  }

  function expectMembershipUpsert(roomId: Types.ObjectId, studentId: string) {
    expect(membershipModel.updateOne).toHaveBeenCalledExactlyOnceWith(
      { roomId, studentId },
      { $setOnInsert: { roomId, studentId, joinedAt: expect.any(Date) } },
      { upsert: true },
    );
  }
});
