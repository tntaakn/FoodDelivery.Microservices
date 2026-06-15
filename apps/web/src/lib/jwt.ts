/**
 * Minimal HS256 JWT signer for "Live" mode.
 *
 * The platform has NO auth-service yet (see CONTEXT.md): the gateway only
 * *verifies* HS256 tokens signed with its `JWT_SECRET`. So to call protected
 * routes (cart/orders) against the real gateway, this demo mints a short-lived
 * HS256 token in the browser using a secret the user supplies in Settings (it
 * must match the gateway's `.env` `JWT_SECRET`). Demo mode never needs this.
 */

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function utf8(input: string): Uint8Array<ArrayBuffer> {
  // Copy into an explicitly ArrayBuffer-backed view so the bytes satisfy the
  // BufferSource (ArrayBufferView<ArrayBuffer>) parameter of Web Crypto APIs —
  // TextEncoder().encode() is typed as Uint8Array<ArrayBufferLike>.
  const encoded = new TextEncoder().encode(input);
  const out = new Uint8Array(new ArrayBuffer(encoded.byteLength));
  out.set(encoded);
  return out;
}

export interface JwtClaims {
  sub: string;
  email?: string;
  roles?: string[];
  [key: string]: unknown;
}

/**
 * Sign an HS256 JWT. `expiresInSec` defaults to 1 day (matches the gateway's
 * default `JWT_EXPIRES_IN=1d`). Issued/expiry are derived from `Date.now()`.
 */
export async function signJwtHS256(
  claims: JwtClaims,
  secret: string,
  expiresInSec = 60 * 60 * 24,
): Promise<string> {
  const header = { alg: 'HS256', typ: 'JWT' };
  const iat = Math.floor(Date.now() / 1000);
  const payload = { ...claims, iat, exp: iat + expiresInSec };

  const encodedHeader = base64UrlEncode(utf8(JSON.stringify(header)));
  const encodedPayload = base64UrlEncode(utf8(JSON.stringify(payload)));
  const signingInput = `${encodedHeader}.${encodedPayload}`;

  const key = await crypto.subtle.importKey(
    'raw',
    utf8(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, utf8(signingInput));
  const encodedSignature = base64UrlEncode(new Uint8Array(signature));

  return `${signingInput}.${encodedSignature}`;
}
