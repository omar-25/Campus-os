import { Catch, ConflictException } from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { isDuplicateKeyError } from './transactions.js';

/** A unique index that the code did not handle itself becomes a 409, not a 500. */
@Catch()
export class DuplicateKeyFilter extends BaseExceptionFilter {
  override catch(exception: unknown, host: ArgumentsHost) {
    super.catch(
      isDuplicateKeyError(exception)
        ? new ConflictException('This already exists')
        : exception,
      host,
    );
  }
}
