/**
 * Opportunity score, 0–100, from the grouped keywords' metrics:
 *   - up to 60 points for combined monthly search volume (logarithmic:
 *     10 → 15, 100 → 30, 1,000 → 45, 10,000+ → 60)
 *   - up to 40 points for ease of ranking (100 − average difficulty);
 *     20 when no difficulty data is available
 * No keywords → 0. Manual priority is kept separate and sorts first.
 */
export function computeOpportunityScore(
  keywords: { searchVolume: number | null; difficulty: number | null }[],
): number {
  if (keywords.length === 0) return 0;

  const volume = keywords.reduce((sum, k) => sum + (k.searchVolume ?? 0), 0);
  const volumePoints = Math.min(1, Math.log10(volume + 1) / 4) * 60;

  const difficulties = keywords.map((k) => k.difficulty).filter((d): d is number => d !== null);
  const easePoints =
    difficulties.length === 0
      ? 20
      : ((100 - difficulties.reduce((a, b) => a + b, 0) / difficulties.length) / 100) * 40;

  return Math.max(0, Math.min(100, Math.round(volumePoints + easePoints)));
}
