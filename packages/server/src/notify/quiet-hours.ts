/** Quiet hours as local clock times, e.g. `{ start: '22:00', end: '07:00' }` (may wrap midnight). */
export interface QuietHours {
  start: string;
  end: string;
}

const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** Minutes since midnight for `HH:MM`, or `null` when the text is not a valid 24-hour time. */
export function parseClock(text: string): number | null {
  const match = CLOCK.exec(text);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * True when `now` (local time) is inside the quiet hours. The start is included, the end is not.
 * A window with `start === end` is empty, and an invalid window never silences anything
 * (a typo must not hide a notification the owner needs).
 */
export function inQuietHours(now: Date, quiet: QuietHours | null | undefined): boolean {
  if (!quiet) return false;
  const start = parseClock(quiet.start);
  const end = parseClock(quiet.end);
  if (start === null || end === null || start === end) return false;
  const minutes = now.getHours() * 60 + now.getMinutes();
  return start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
}
