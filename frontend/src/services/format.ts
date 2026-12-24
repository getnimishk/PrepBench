// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.

/** A byte count the way a person reads one: "1.8 MB", not "1843200". */
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}

/** "1 topic", "3 topics". Pass `many` when the plural isn't the word plus an s. */
export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;

/** Planned hours: "3h", "2.5h". */
export const hours = (h: number): string => (Number.isInteger(h) ? `${h}h` : `${h.toFixed(1)}h`);

/** "24 Dec", or null for a missing or unreadable date. */
export function dayMonth(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/** "24 Dec 2026". */
export const dayMonthYear = (iso: string): string =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** When a preparation was last worked on: "today", else the day and month. */
export function lastWorked(iso?: string | null): string | null {
  const day = dayMonth(iso);
  if (day === null) return null;
  return new Date(iso!).toDateString() === new Date().toDateString() ? 'today' : day;
}

/** A naive server timestamp is UTC; read it as such. */
export function fromServerTime(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  return new Date(/[zZ]|[+-]\d{2}:?\d{2}$/.test(iso) ? iso : `${iso}Z`);
}
