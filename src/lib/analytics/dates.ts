/**
 * Date handling for Search Console syncs. Dates are YYYY-MM-DD in UTC,
 * matching Search Console's own reporting.
 */

/** Search Console's final data lags by about 2–3 days; we stop 3 days back. */
export const DATA_LAG_DAYS = 3;
/** First sync imports this many days. */
export const BACKFILL_DAYS = 90;
/** Recent days are re-fetched each sync in case they were incomplete. */
export const OVERLAP_DAYS = 3;
export const CHUNK_DAYS = 7;

export const toDate = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (date: string, days: number) => toDate(new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000));
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

/** The date range to fetch, or null if there's nothing new. */
export function syncRange(dataThrough: string | null | undefined, now = new Date()): { start: string; end: string } | null {
  const end = addDays(toDate(now), -DATA_LAG_DAYS);
  const start = dataThrough ? addDays(dataThrough, 1 - OVERLAP_DAYS) : addDays(end, 1 - BACKFILL_DAYS);
  return start <= end ? { start, end } : null;
}

/** Splits a range into chunks of up to CHUNK_DAYS (each one workflow step). */
export function chunkRange(range: { start: string; end: string }, size = CHUNK_DAYS): { start: string; end: string }[] {
  const chunks: { start: string; end: string }[] = [];
  for (let start = range.start; start <= range.end; start = addDays(start, size)) {
    const end = addDays(start, size - 1);
    chunks.push({ start, end: end < range.end ? end : range.end });
  }
  return chunks;
}
