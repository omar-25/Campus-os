import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcrypt';
import { UsersService } from '../users/users.service.js';
import { SignupDto } from './DTO/signup.dto.js';
import { loginDto } from './DTO/login.dto.js';

const SALT_ROUNDS = 10;

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
  ) {}

  async signup(dto: SignupDto) {
    const password = await bcrypt.hash(dto.password, SALT_ROUNDS);
    return this.usersService.create({
      name: dto.name,
      email: dto.email,
      password,
    });
  }

  async login(dto: loginDto) {
    const user = await this.usersService.findByEmailForLogin(dto.email);

    if (!user) throw new UnauthorizedException('Invalid credentials');
    const ok = await bcrypt.compare(dto.password, user.password);
    if (!ok) throw new UnauthorizedException('Invalid credentials');

    const accessToken = await this.jwtService.signAsync({
      sub: user.id,
      roles: user.roles,
    });

    return {
      accessToken,
      user: { id: user.id, name: user.name, email: user.email, roles: user.roles },
    };
  }
}