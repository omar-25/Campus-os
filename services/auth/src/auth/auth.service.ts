import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcrypt';
import { UsersService, type SafeUser } from '../users/users.service.js';
import { loginDto } from './DTO/login.dto.js';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
  ) {}

  async login(dto: loginDto) {
    const user = await this.usersService.findByEmailForLogin(dto.email);

    if (!user) throw new UnauthorizedException('Invalid credentials');
    const ok = await bcrypt.compare(dto.password, user.password);
    if (!ok) throw new UnauthorizedException('Invalid credentials');

    return this.session({
      id: user.id,
      name: user.name,
      email: user.email,
      roles: user.roles,
    });
  }

  async session(user: SafeUser) {
    const accessToken = await this.jwtService.signAsync({
      sub: user.id,
      roles: user.roles,
    });
    return { accessToken, user };
  }
}
