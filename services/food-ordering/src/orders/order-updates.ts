import { Injectable } from '@nestjs/common';
import type { OnModuleDestroy } from '@nestjs/common';
import { Subject, filter } from 'rxjs';
import type { Observable } from 'rxjs';
import type { OrderRecord } from './order.schema.js';

/**
 * In-process publish/subscribe for live order tracking. Writers publish
 * after their transaction commits; SSE streams subscribe per order.
 *
 * Only reaches clients connected to this instance. Running several
 * instances would need a shared channel such as Redis pub/sub.
 */
@Injectable()
export class OrderUpdates implements OnModuleDestroy {
  private readonly updates = new Subject<OrderRecord>();

  publish(order: OrderRecord): void {
    this.updates.next(order);
  }

  of(orderId: string): Observable<OrderRecord> {
    return this.updates.pipe(filter((order) => order.id === orderId));
  }

  onModuleDestroy() {
    this.updates.complete();
  }
}
