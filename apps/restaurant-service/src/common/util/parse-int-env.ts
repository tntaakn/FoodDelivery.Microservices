/**
 * Parse a numeric env value with a safe fallback. A missing OR malformed value
 * (non-finite, or ≤ 0) returns the fallback, so a config typo can't silently
 * become NaN — which would otherwise break the consumer's prefetch setting.
 */
export function parseIntEnv(raw: string | undefined, fallback: number): number {
  if (raw === undefined) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}
