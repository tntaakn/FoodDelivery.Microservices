/** ID helpers. The backend uses UUID v4 for all aggregate ids. */

export function uuid(): string {
  // crypto.randomUUID is available in all modern browsers (secure contexts) and
  // in Node ≥ 19; this UI only runs in the browser.
  return crypto.randomUUID();
}

/** A monotonic-ish short sequence id for client-only log/toast keys. */
let seq = 0;
export function nextSeq(prefix = 'evt'): string {
  seq += 1;
  return `${prefix}_${seq}`;
}
