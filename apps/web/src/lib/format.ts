/** Date/time + misc display helpers (vi-VN locale). */

const TIME = new Intl.DateTimeFormat('vi-VN', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

const DATETIME = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function formatTime(value: string | number | Date): string {
  return TIME.format(new Date(value));
}

export function formatDateTime(value: string | number | Date): string {
  return DATETIME.format(new Date(value));
}

/** "12 giây trước", "3 phút trước"… coarse relative time for activity logs. */
export function formatRelative(value: string | number | Date, now = Date.now()): string {
  const diffMs = now - new Date(value).getTime();
  const s = Math.max(0, Math.round(diffMs / 1000));
  if (s < 5) return 'vừa xong';
  if (s < 60) return `${s} giây trước`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} phút trước`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} giờ trước`;
  const d = Math.round(h / 24);
  return `${d} ngày trước`;
}

/** Short id for display, e.g. "a1b2c3d4-…" → "a1b2c3d4". */
export function shortId(id: string): string {
  return id.length <= 8 ? id : id.slice(0, 8);
}

/** First letters for an avatar fallback. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
