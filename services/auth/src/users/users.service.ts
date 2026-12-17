import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CreateUserData, UsersRepository } from './user.repositoy.js';
import { UserDocument, UserRole } from './users.schema.js';

export interface SafeUser {
  id: string;
  name: string;
  email: string;
  roles: UserRole[];
}

@Injectable()
export class UsersService {
  constructor(private readonly usersRepository: UsersRepository) {}

  private toSafe(user: UserDocument): SafeUser {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      roles: user.roles,
    };
  }

  async create(data: CreateUserData): Promise<SafeUser> {
    try {
      const user = await this.usersRepository.create(data);
      return this.toSafe(user);
    } catch (err: any) {
      if (err?.code === 11000) {
        throw new ConflictException('Email already registered');
      }
      throw err;
    }
  }

  async findById(id: string): Promise<SafeUser> {
    const user = await this.usersRepository.findById(id);
    if (!user) throw new NotFoundException('User not found');
    return this.toSafe(user);
  }

  async findActiveUser(id: string): Promise<SafeUser | null> {
    const user = await this.usersRepository.findById(id);
    return user ? this.toSafe(user) : null;
  }

  async findByEmailForLogin(email: string): Promise<UserDocument | null> {
    return this.usersRepository.findByEmail(email);
  }

  async lookupByEmail(email: string): Promise<SafeUser> {
    const user = await this.usersRepository.findByEmail(email);
    if (!user) throw new NotFoundException('User not found');
    return this.toSafe(user);
  }

  /** The users that exist among `ids`, in the order asked for. */
  async lookupByIds(ids: string[]): Promise<SafeUser[]> {
    const found = new Map(
      (await this.usersRepository.findByIds(ids)).map((user) => [
        user.id as string,
        this.toSafe(user),
      ]),
    );
    return ids.flatMap((id) => found.get(id) ?? []);
  }

  async update(
    id: string,
    data: { name?: string; password?: string },
  ): Promise<SafeUser> {
    const user = await this.usersRepository.update(id, data);
    if (!user) throw new NotFoundException('User not found');
    return this.toSafe(user);
  }

  async addRole(id: string, role: UserRole): Promise<SafeUser> {
    const user = await this.usersRepository.addRole(id, role);
    if (!user) throw new NotFoundException('User not found');
    return this.toSafe(user);
  }

  async removeRole(id: string, role: UserRole): Promise<SafeUser> {
    const updated = await this.usersRepository.removeRole(id, role);
    if (updated) return this.toSafe(updated);

    // Nothing matched: the user is missing or has a single role.
    const user = await this.findById(id);
    if (user.roles.includes(role)) {
      throw new ConflictException("Cannot remove the user's only role");
    }
    return user;
  }

  // DELETE
  async delete(id: string): Promise<void> {
    const user = await this.usersRepository.delete(id);
    if (!user) throw new NotFoundException('User not found');
  }
}
