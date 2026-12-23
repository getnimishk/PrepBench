// PrepBench - Copyright (c) 2026 Nimish Kanungo
// Licensed under the PolyForm Noncommercial License 1.0.0 (see LICENSE).
// Commercial use requires a separate licence from the copyright holder.


/**
 * How a possibly-null percentage should be shown.
 *
 * The backend returns null (never 0) whenever a percentage isn't computable,
 * so every render site has to distinguish "0% done" from "nothing to measure".
 * Centralising it here means that distinction can't quietly decay into
 * `pct ?? 0` at one call site and read as a fabricated zero.
 */
export function formatPercentage(value: number | null): string {
  return value === null || value === undefined ? '—' : `${value}%`;
}
