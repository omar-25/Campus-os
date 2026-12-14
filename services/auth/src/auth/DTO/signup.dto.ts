import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MinLength } from "class-validator";

export class SignupDto {
    @ApiProperty({ example: 'Sara Ali', minLength: 3 })
    @IsString()
    @MinLength(3)
    name!: string;
    
    @ApiProperty({ example: 'password123', minLength: 8 })
    @IsString()
    @MinLength(8)
    password!: string;

    @ApiProperty({ example: 'student@example.com', format: 'email' })
    @IsEmail()
    email!: string;
}