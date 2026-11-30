import type { Attention } from './attention.js';
import { inQuietHours, type QuietHours } from './quiet-hours.js';

export interface NotifierOptions {
  /** Delivers one notification; returns false when it could not be shown. */
  send: (item: Attention) => Promise<boolean>;
  quietHours?: QuietHours | null;
}

/**
 * Turns the changing list of "what needs the owner" into notifications: each item is announced
 * once while it lasts (and again if it goes away and comes back), nothing is sent in quiet hours
 * (the item stays pending and is announced when they end), and a failed delivery is retried on
 * the next call.
 */
export class Notifier {
  private readonly announced = new Set<string>();

  constructor(private readonly options: NotifierOptions) {}

  /** Call with the current items (e.g. on every project change); returns what was sent. */
  async notify(
    items: readonly Attention[],
    now: Date,
    quietHours: QuietHours | null | undefined = this.options.quietHours,
  ): Promise<Attention[]> {
    const current = new Set(items.map((i) => i.key));
    for (const key of this.announced) if (!current.has(key)) this.announced.delete(key);
    if (inQuietHours(now, quietHours)) return [];
    const sent: Attention[] = [];
    for (const item of items) {
      if (this.announced.has(item.key)) continue;
      let delivered: boolean;
      try {
        delivered = await this.options.send(item);
      } catch {
        delivered = false;
      }
      if (delivered) {
        this.announced.add(item.key);
        sent.push(item);
      }
    }
    return sent;
  }
}
