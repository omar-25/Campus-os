import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { EVENT_PUBLISHER, LoggingEventPublisher } from './event-publisher.js';
import { OutboxRelay } from './outbox-relay.js';
import {
  OutboxEvent,
  OutboxEventSchema,
  OutboxRepository,
} from './outbox.repository.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: OutboxEvent.name, schema: OutboxEventSchema },
    ]),
  ],
  providers: [
    OutboxRepository,
    OutboxRelay,
    // Replace with a broker or Notifications client once that service exists.
    { provide: EVENT_PUBLISHER, useClass: LoggingEventPublisher },
  ],
  exports: [OutboxRepository, OutboxRelay],
})
export class OutboxModule {}
