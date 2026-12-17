import { Inject, Injectable, Logger } from '@nestjs/common';
import type {
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EVENT_PUBLISHER } from './event-publisher.js';
import type { EventPublisher } from './event-publisher.js';
import { OutboxRepository } from './outbox.repository.js';

const LOCK_MS = 30_000;
const BATCH_SIZE = 50;
const MAX_BACKOFF_MS = 5 * 60_000;

/**
 * Polling publisher for the transactional outbox: sends events that were
 * committed with the change they describe, and retries failures with
 * exponential backoff. OUTBOX_POLL_MS=0 turns the timer off (tests call
 * `relayDue` themselves).
 */
@Injectable()
export class OutboxRelay
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger('OutboxRelay');
  private timer?: NodeJS.Timeout;
  private running?: Promise<number>;

  constructor(
    private readonly outbox: OutboxRepository,
    @Inject(EVENT_PUBLISHER) private readonly publisher: EventPublisher,
    private readonly config: ConfigService,
  ) {}

  onApplicationBootstrap() {
    const interval = Number(this.config.get<string>('OUTBOX_POLL_MS') ?? 2000);
    if (!Number.isFinite(interval) || interval <= 0) return;

    this.timer = setInterval(() => {
      this.relayDue().catch((error: unknown) =>
        this.logger.error(`Outbox relay failed: ${String(error)}`),
      );
    }, interval);
    this.timer.unref();
  }

  async onApplicationShutdown() {
    clearInterval(this.timer);
    await this.running?.catch(() => undefined);
  }

  /** Sends every event that is due. Returns how many were delivered. */
  relayDue(): Promise<number> {
    // One run at a time: a slow publisher must not stack up timer ticks.
    this.running ??= this.sendBatch().finally(() => {
      this.running = undefined;
    });
    return this.running;
  }

  private async sendBatch(): Promise<number> {
    let delivered = 0;
    for (let i = 0; i < BATCH_SIZE; i++) {
      const now = new Date();
      const event = await this.outbox.claimNext(now, LOCK_MS);
      if (!event) break;

      try {
        await this.publisher.publish({
          id: event.id,
          type: event.type,
          occurredAt: event.occurredAt.toISOString(),
          payload: event.payload,
        });
        await this.outbox.markSent(event.id, new Date());
        delivered++;
      } catch (error) {
        const delay = Math.min(1000 * 2 ** event.attempts, MAX_BACKOFF_MS);
        this.logger.warn(
          `Could not publish ${event.type} ${event.id}, retrying in ${delay} ms`,
        );
        await this.outbox.markFailed(
          event.id,
          String(error),
          new Date(Date.now() + delay),
        );
      }
    }
    return delivered;
  }
}
