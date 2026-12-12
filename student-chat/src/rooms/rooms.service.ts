import {
  Injectable,
  ForbiddenException,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, isValidObjectId } from 'mongoose';

import { Room } from './schemas/room.schema.js';
import type { RoomDocument } from './schemas/room.schema.js';

import { Membership } from './schemas/membership.schema.js';
import type { MembershipDocument } from './schemas/membership.schema.js';

import { CoursesService } from '../courses/courses.service.js';
import { CreateSubgroupDto } from './dto/create-subgroup.dto.js';

@Injectable()
export class RoomsService {
  constructor(
    @InjectModel(Room.name)
    private readonly roomModel: Model<RoomDocument>,

    @InjectModel(Membership.name)
    private readonly membershipModel: Model<MembershipDocument>,

    private readonly coursesService: CoursesService,
  ) { }

  // Retrieve rooms joined by the student
  async getMyRooms(studentId: string) {
    const courses =
      await this.coursesService.getStudentCourses(studentId);

    const memberships = await this.membershipModel
      .find({ studentId })
      .exec();

    const roomIds = memberships.map(
      (membership) => membership.roomId,
    );

    return this.roomModel
      .find({
        _id: { $in: roomIds },
        courseId: { $in: courses },
      })
      .exec();
  }

  // Join a course room
  async joinCourseRoom(studentId: string, courseId: string) {
    const hasAccess =
      await this.coursesService.hasCourseAccess(
        studentId,
        courseId,
      );

    if (!hasAccess) {
      throw new ForbiddenException(
        'You are not enrolled in this course',
      );
    }

    const room = await this.roomModel
      .findOneAndUpdate(
        { courseId, type: 'course' },
        {
          $setOnInsert: {
            name: `${courseId} Chat`,
            courseId,
            type: 'course',
            parentRoomId: null,
            createdBy: studentId,
          },
        },
        {
          upsert: true,
          new: true,
          setDefaultsOnInsert: true,
        },
      )
      .exec();

    await this.membershipModel.updateOne(
      {
        roomId: room._id,
        studentId,
      },
      {
        $setOnInsert: {
          roomId: room._id,
          studentId,
          joinedAt: new Date(),
        },
      },
      { upsert: true },
    );

    return room;
  }

  // Create a subgroup inside a course room
  async createSubgroup(
    studentId: string,
    dto: CreateSubgroupDto,
  ) {
    const parentRoom = await this.roomModel
      .findOne({
        _id: dto.parentRoomId,
        type: 'course',
      })
      .exec();

    if (!parentRoom) {
      throw new NotFoundException(
        'Parent course room not found',
      );
    }

    const hasAccess =
      await this.coursesService.hasCourseAccess(
        studentId,
        parentRoom.courseId,
      );

    if (!hasAccess) {
      throw new ForbiddenException(
        'You are not enrolled in this course',
      );
    }

    const isMember = await this.membershipModel.exists({
      roomId: parentRoom._id,
      studentId,
    });

    if (!isMember) {
      throw new ForbiddenException(
        'You must join the course room first',
      );
    }

    const subgroup = await this.roomModel.create({
      name: dto.name,
      courseId: parentRoom.courseId,
      type: 'subgroup',
      parentRoomId: parentRoom._id.toString(),
      createdBy: studentId,
    });

    await this.membershipModel.create({
      roomId: subgroup._id,
      studentId,
      joinedAt: new Date(),
    });

    return subgroup;
  }

  // Retrieve available subgroups inside a course room
  async getSubgroups(
    studentId: string,
    parentRoomId: string,
  ) {
    if (!isValidObjectId(parentRoomId)) {
      throw new BadRequestException('Invalid room ID');
    }

    const parentRoom = await this.roomModel
      .findOne({
        _id: parentRoomId,
        type: 'course',
      })
      .exec();

    if (!parentRoom) {
      throw new NotFoundException(
        'Parent course room not found',
      );
    }

    const hasAccess =
      await this.coursesService.hasCourseAccess(
        studentId,
        parentRoom.courseId,
      );

    if (!hasAccess) {
      throw new ForbiddenException(
        'You are not enrolled in this course',
      );
    }

    const isMember = await this.membershipModel.exists({
      roomId: parentRoom._id,
      studentId,
    });

    if (!isMember) {
      throw new ForbiddenException(
        'You must join the course room first',
      );
    }

    return this.roomModel
      .find({
        parentRoomId: parentRoom._id.toString(),
        type: 'subgroup',
      })
      .exec();
  }

  // Join an existing subgroup
  async joinSubgroup(
    studentId: string,
    subgroupId: string,
  ) {
    if (!isValidObjectId(subgroupId)) {
      throw new BadRequestException('Invalid subgroup ID');
    }

    const subgroup = await this.roomModel
      .findOne({
        _id: subgroupId,
        type: 'subgroup',
      })
      .exec();

    if (!subgroup) {
      throw new NotFoundException('Subgroup not found');
    }

    const hasAccess =
      await this.coursesService.hasCourseAccess(
        studentId,
        subgroup.courseId,
      );

    if (!hasAccess) {
      throw new ForbiddenException(
        'You are not enrolled in this course',
      );
    }

    if (
      !subgroup.parentRoomId ||
      !isValidObjectId(subgroup.parentRoomId)
    ) {
      throw new NotFoundException(
        'Parent course room not found',
      );
    }

    const parentRoom = await this.roomModel
      .findOne({
        _id: subgroup.parentRoomId,
        type: 'course',
        courseId: subgroup.courseId,
      })
      .exec();

    if (!parentRoom) {
      throw new NotFoundException(
        'Parent course room not found',
      );
    }

    const isParentMember =
      await this.membershipModel.exists({
        roomId: parentRoom._id,
        studentId,
      });

    if (!isParentMember) {
      throw new ForbiddenException(
        'You must join the course room first',
      );
    }

    await this.membershipModel.updateOne(
      {
        roomId: subgroup._id,
        studentId,
      },
      {
        $setOnInsert: {
          roomId: subgroup._id,
          studentId,
          joinedAt: new Date(),
        },
      },
      { upsert: true },
    );

    return subgroup;
  }
  // Verify that a student can access a room
  async validateRoomAccess(
    studentId: string,
    roomId: string,
  ) {
    if (!isValidObjectId(roomId)) {
      throw new BadRequestException('Invalid room ID');
    }

    const room = await this.roomModel
      .findById(roomId)
      .exec();

    if (!room) {
      throw new NotFoundException('Room not found');
    }

    const hasAccess =
      await this.coursesService.hasCourseAccess(
        studentId,
        room.courseId,
      );

    if (!hasAccess) {
      throw new ForbiddenException(
        'You are not enrolled in this course',
      );
    }

    const isMember = await this.membershipModel.exists({
      roomId: room._id,
      studentId,
    });

    if (!isMember) {
      throw new ForbiddenException(
        'You are not a member of this room',
      );
    }

    return room;
  }
}