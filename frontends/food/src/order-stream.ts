import { ApiError, BASE_URL, type OrderStatus } from './api';
import { isFinal } from './order-status';

export interface ServerEvent {
  event: string;
  data: string;
  id?: string;
}

export interface StatusUpdate {
  orderId: string;
  status: OrderStatus;
  at: string;
  reason: string | null;
}

/**
 * Splits a text/event-stream into events, as EventSource would. Chunks may
 * end anywhere, even inside a line. Comment lines (the `: ping` heartbeat)
 * are skipped.
 */
export class EventStreamParser {
  private buffer = '';
  private event = '';
  private data: string[] = [];
  private id: string | undefined;

  push(chunk: string): ServerEvent[] {
    this.buffer += chunk;
    // A \r at the end may be the first half of a \r\n split across chunks:
    // keep it back, or the \n would later read as a second, blank line.
    const heldCr = this.buffer.endsWith('\r');
    const ready = heldCr ? this.buffer.slice(0, -1) : this.buffer;
    const lines = ready.split(/\r\n|\r|\n/);
    this.buffer = (lines.pop() ?? '') + (heldCr ? '\r' : '');
    const events: ServerEvent[] = [];

    for (const line of lines) {
      if (line === '') {
        if (this.data.length) {
          events.push({
            event: this.event || 'message',
            data: this.data.join('\n'),
            id: this.id,
          });
        }
        this.event = '';
        this.data = [];
        continue;
      }
      if (line.startsWith(':')) continue;
      const colon = line.indexOf(':');
      const field = colon === -1 ? line : line.slice(0, colon);
      let value = colon === -1 ? '' : line.slice(colon + 1);
      if (value.startsWith(' ')) value = value.slice(1);
      if (field === 'event') this.event = value;
      else if (field === 'data') this.data.push(value);
      else if (field === 'id') this.id = value;
    }
    return events;
  }
}

interface WatchOptions {
  signal: AbortSignal;
  onStatus: (update: StatusUpdate) => void;
  /** True while a stream is open, false while reconnecting. */
  onLive?: (live: boolean) => void;
  /** Waits between reconnects, in ms. Tests shorten them. */
  retryDelays?: number[];
}

const RETRY_DELAYS = [1_000, 2_000, 5_000, 10_000, 15_000];

/**
 * Follows an order's status over Server-Sent Events until it is collected or
 * rejected, or `signal` aborts. Uses fetch, not EventSource, because the
 * gateway needs the Bearer token in the Authorization header.
 *
 * Every connection starts with the current status, so a dropped stream is
 * simply reopened. Resolves when the order reaches a final status or the
 * signal aborts. Rejects with an ApiError the stream can't recover from
 * (401, 403, 404).
 */
export async function watchOrder(
  orderId: string,
  token: string,
  { signal, onStatus, onLive, retryDelays = RETRY_DELAYS }: WatchOptions,
): Promise<void> {
  let failures = 0;

  while (!signal.aborted) {
    let finished = false;
    try {
      const response = await fetch(
        `${BASE_URL}/food/orders/${encodeURIComponent(orderId)}/events`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'text/event-stream',
          },
          signal,
        },
      );
      if (!response.ok || !response.body) {
        const data = await response.json().catch(() => null);
        const error = new ApiError(
          response.status,
          data?.message ?? 'Could not follow this order.',
        );
        if ([401, 403, 404].includes(response.status)) throw error;
        throw Object.assign(error, { retry: true });
      }

      onLive?.(true);
      const parser = new EventStreamParser();
      const reader = response.body
        .pipeThrough(new TextDecoderStream())
        .getReader();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        for (const event of parser.push(value)) {
          if (event.event !== 'status') continue;
          const update = JSON.parse(event.data) as StatusUpdate;
          failures = 0;
          onStatus(update);
          if (isFinal(update.status)) finished = true;
        }
      }
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof ApiError && !('retry' in error)) throw error;
      // A network error or a dropped stream: reconnect below.
    }
    if (finished || signal.aborted) return;

    onLive?.(false);
    const delay = retryDelays[Math.min(failures, retryDelays.length - 1)];
    failures += 1;
    await sleep(delay, signal);
  }
}

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}
