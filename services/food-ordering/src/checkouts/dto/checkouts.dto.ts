import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsMongoId,
  IsNotEmpty,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export const MAX_QUANTITY = 20;
export const MAX_LINES = 30;

export class CartLineDto {
  @ApiProperty()
  @IsMongoId()
  itemId: string;

  @ApiProperty({ minimum: 1, maximum: MAX_QUANTITY })
  @IsInt()
  @Min(1)
  @Max(MAX_QUANTITY)
  quantity: number;
}

export class CreateCheckoutDto {
  @ApiProperty()
  @IsMongoId()
  shopId: string;

  @ApiProperty({ type: [CartLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_LINES)
  @ValidateNested({ each: true })
  @Type(() => CartLineDto)
  items: CartLineDto[];

  @ApiProperty({
    description:
      'With the fake provider: fake_success, fake_declined or fake_pending',
    example: 'fake_success',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  paymentMethod: string;
}
