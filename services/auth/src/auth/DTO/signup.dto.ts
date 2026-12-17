import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MinLength } from "class-validator";
import { IsUniversityEmail } from "./university-email.validator.js";

export class SignupDto {
    @ApiProperty({ example: 'Sara Ali', minLength: 3 })
    @IsString()
    @MinLength(3)
    name!: string;
    
    @ApiProperty({ example: 'password123', minLength: 8 })
    @IsString()
    @MinLength(8)
    password!: string;

    @ApiProperty({
        example: 'student@university.edu',
        format: 'email',
        description: 'Must be a university address (see ALLOWED_EMAIL_DOMAINS).',
    })
    @IsEmail()
    @IsUniversityEmail()
    email!: string;
}