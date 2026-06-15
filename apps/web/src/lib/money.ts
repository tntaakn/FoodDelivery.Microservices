/**
 * Money helpers. Every `*Minor` value in this system is an integer amount in
 * VND (the platform's single currency; VND has no sub-unit, so "minor" == whole
 * VND). Never use floats for money.
 */

const VND = new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
  maximumFractionDigits: 0,
});

/** Format an integer VND amount, e.g. 45000 → "45.000 ₫". */
export function formatVnd(minor: number): string {
  return VND.format(Math.round(minor));
}

/** Compact plain-number format, e.g. 45000 → "45.000". */
export function formatNumber(value: number): string {
  return new Intl.NumberFormat('vi-VN').format(Math.round(value));
}

/** Sum line items into a server-style total (defensive recompute on the client). */
export function sumLines(lines: { unitMinor: number; quantity: number }[]): number {
  return lines.reduce((acc, l) => acc + l.unitMinor * l.quantity, 0);
}
