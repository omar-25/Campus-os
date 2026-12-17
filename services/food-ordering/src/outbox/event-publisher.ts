import { Logger } from '@nestjs/common';

/** Injection token for the active EventPublisher. */
export const EVENT_PUBLISHER = Symbol('EVENT_PUBLISHER');

/**
 * What other services receive. `id` is stable across retries: delivery is
 * at least once, so consumers (the Notifications service) must ignore an
 * `id` they have already handled.
 */
export interface IntegrationEvent<P = Record<string, unknown>> {
  id: string;
  type: string;
  occurredAt: string;
  payload: P;
}

/** A port. Swap the adapter for a broker or an HTTP call later. */
export interface EventPublisher {
  /** Resolves once delivered; rejects to have the outbox retry later. */
  publish(event: IntegrationEvent): Promise<void>;
}

/** Until the Notifications service exists, events are only logged. */
export class LoggingEventPublisher implements EventPublisher {
  private readonly logger = new Logger('Events');

  publish(event: IntegrationEvent): Promise<void> {
    this.logger.log(
      `${event.type} ${event.id} ${JSON.stringify(event.payload)}`,
    );
    return Promise.resolve();
  }
}
