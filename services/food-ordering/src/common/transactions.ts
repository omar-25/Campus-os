import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { ClientSession, Connection } from 'mongoose';

/**
 * Runs work in one MongoDB transaction. Repositories take the session it
 * passes so their writes commit or roll back together. Needs a replica set
 * (Atlas is one); tests replace it with a fake that just calls `work`.
 */
@Injectable()
export class Transactions {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  run<T>(work: (session?: ClientSession) => Promise<T>): Promise<T> {
    return this.connection.transaction((session) => work(session));
  }
}

export function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === 11000
  );
}
