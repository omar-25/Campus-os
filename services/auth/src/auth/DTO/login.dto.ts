import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, MinLength } from "class-validator";

export class loginDto{
    @ApiProperty({ example: 'student@example.com', format: 'email' })
    @IsEmail()
    email!: string;

    @ApiProperty({ example: 'password123', minLength: 8 })
    @MinLength(8)
    password!: string;
}
