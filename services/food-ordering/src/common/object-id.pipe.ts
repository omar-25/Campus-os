import { BadRequestException, Injectable } from '@nestjs/common';
import type { PipeTransform } from '@nestjs/common';
import { isObjectIdOrHexString } from 'mongoose';

/** Rejects route IDs that are not MongoDB ObjectIds with a 400. */
@Injectable()
export class ObjectIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (typeof value !== 'string' || !isObjectIdOrHexString(value)) {
      throw new BadRequestException('Invalid ID');
    }
    return value;
  }
}
