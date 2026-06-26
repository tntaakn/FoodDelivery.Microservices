import {
  KEYCLOAK_CLIENT_ID,
  KEYCLOAK_REALM,
  KEYCLOAK_URL,
  ROLES,
} from './constants';
import type { AuthUser, Role } from './types';

const OIDC_SESSION_KEY = 'foodflow.oidc.pkce.v1';
const OIDC_CONTINUE_PARAM = 'kc_continue';
const TOKEN_EXCHANGE_TIMEOUT_MS = 15000;
const ACCESS_TOKEN_REFRESH_SKEW_MS = 30000;
const ROLE_SET = new Set<string>(ROLES);

type AuthMode = 'login' | 'register';

interface OidcSession {
  state: string;
  codeVerifier: string;
  appRole: Role;
  returnPath: string;
}

interface TokenResponse {
  access_token: string;
  id_token?: string;
  refresh_token?: string;
  expires_in?: number;
}

interface AuthResult {
  user: AuthUser;
  expectedRole: Role;
  returnPath: string;
}

/**
 * Error from the Keycloak token endpoint. `transient` marks failures that are
 * worth retrying (network/timeout/5xx) and must NOT log the user out; a
 * non-transient error (e.g. `invalid_grant`) means the refresh token is truly
 * dead and the session should be cleared.
 */
export class KeycloakTokenError extends Error {
  constructor(
    message: string,
    readonly transient: boolean,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'KeycloakTokenError';
  }
}

export async function startKeycloakAuth(
  mode: AuthMode,
  appRole: Role,
  returnPath: string,
  idTokenHint?: string,
): Promise<void> {
  const codeVerifier = randomBase64Url(32);
  const state = randomBase64Url(24);
  const session: OidcSession = { state, codeVerifier, appRole, returnPath };
  sessionStorage.setItem(OIDC_SESSION_KEY, JSON.stringify(session));

  if (mode === 'login' && idTokenHint) {
    // We still hold an id_token, so clear the browser Keycloak SSO session first
    // (lets the user switch accounts). id_token_hint makes this logout SILENT.
    // When there is NO id_token_hint we MUST NOT take this hop: Keycloak would
    // show its "Do you want to log out?" confirmation page (the "phải đăng xuất
    // rồi mới đăng nhập lại được" bug). Instead we go straight to the authorize
    // endpoint, where `prompt=login` already forces a fresh credential prompt.
    window.location.assign(logoutUrl(loginContinueUrl(), idTokenHint));
    return;
  }

  window.location.assign(await authorizationUrl(mode, session));
}

/**
 * RP-initiated logout URL that returns to the app's `/login`. Passing the stored
 * id_token as `id_token_hint` clears the Keycloak SSO session without the logout
 * confirmation page, keeping the SSO session in sync with the app session.
 */
export function keycloakLogoutUrl(idTokenHint: string | undefined): string {
  return logoutUrl(`${window.location.origin}/login`, idTokenHint);
}

export async function continueKeycloakLogin(): Promise<void> {
  const session = readSession();
  if (!session) {
    throw new Error('Keycloak login session is missing or expired.');
  }
  window.location.assign(await authorizationUrl('login', session));
}

function loginContinueUrl(): string {
  return `${window.location.origin}/login?${OIDC_CONTINUE_PARAM}=1`;
}

function logoutUrl(postLogoutRedirectUri: string, idTokenHint?: string): string {
  const params = new URLSearchParams({
    client_id: KEYCLOAK_CLIENT_ID,
    post_logout_redirect_uri: postLogoutRedirectUri,
  });
  if (idTokenHint) params.set('id_token_hint', idTokenHint);
  return `${issuerUrl()}/protocol/openid-connect/logout?${params}`;
}

async function authorizationUrl(mode: AuthMode, session: OidcSession): Promise<string> {
  const params = new URLSearchParams({
    client_id: KEYCLOAK_CLIENT_ID,
    response_type: 'code',
    scope: 'openid profile email',
    redirect_uri: callbackUrl(),
    state: session.state,
    code_challenge: await sha256Base64Url(session.codeVerifier),
    code_challenge_method: 'S256',
  });
  const endpoint = mode === 'register' ? 'registrations' : 'auth';
  if (mode === 'login') {
    params.set('prompt', 'login');
  }
  return `${issuerUrl()}/protocol/openid-connect/${endpoint}?${params}`;
}

export async function completeKeycloakAuth(search: string): Promise<AuthResult> {
  const params = new URLSearchParams(search);
  const error = params.get('error');
  if (error) throw new Error(params.get('error_description') ?? error);

  const code = params.get('code');
  const state = params.get('state');
  if (!code || !state) throw new Error('Keycloak callback is missing code or state.');

  const session = readSession();
  sessionStorage.removeItem(OIDC_SESSION_KEY);
  if (!session || state !== session.state) {
    throw new Error('Keycloak state is invalid or expired.');
  }

  const token = await exchangeCode(code, session.codeVerifier);
  const user = authUserFromToken(token);

  return { user, expectedRole: session.appRole, returnPath: session.returnPath };
}

export function shouldRefreshAccessToken(user: AuthUser): boolean {
  const expiresAt =
    typeof user.accessTokenExpiresAt === 'number'
      ? user.accessTokenExpiresAt
      : accessTokenExpiresAt(undefined, decodeJwt(user.accessToken));
  return typeof expiresAt === 'number' && expiresAt <= Date.now() + ACCESS_TOKEN_REFRESH_SKEW_MS;
}

export async function refreshKeycloakAuth(user: AuthUser): Promise<AuthUser> {
  if (!user.refreshToken) {
    throw new Error('Phiên hiện tại không có Keycloak refresh token. Hãy đăng nhập lại.');
  }

  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: KEYCLOAK_CLIENT_ID,
    refresh_token: user.refreshToken,
  });
  return authUserFromToken(await requestToken(body), user);
}

function issuerUrl(): string {
  return `${KEYCLOAK_URL.replace(/\/+$/, '')}/realms/${KEYCLOAK_REALM}`;
}

function callbackUrl(): string {
  return `${window.location.origin}/auth/callback`;
}

async function exchangeCode(code: string, codeVerifier: string): Promise<TokenResponse> {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: KEYCLOAK_CLIENT_ID,
    redirect_uri: callbackUrl(),
    code,
    code_verifier: codeVerifier,
  });
  return requestToken(body);
}

async function requestToken(body: URLSearchParams): Promise<TokenResponse> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), TOKEN_EXCHANGE_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(`${issuerUrl()}/protocol/openid-connect/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: controller.signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new KeycloakTokenError(
        'Keycloak token endpoint không phản hồi. Hãy kiểm tra Keycloak đang chạy và client webOrigins/redirectUris đúng.',
        true,
      );
    }
    // Network/CORS failure — transient, keep the session and let a retry recover.
    throw new KeycloakTokenError((error as Error).message, true);
  } finally {
    window.clearTimeout(timeoutId);
  }

  if (!response.ok) {
    const text = await response.text();
    const code = parseTokenErrorCode(text);
    // Only an explicit `invalid_grant` means the refresh token is truly dead and
    // the session must be cleared. Everything else — 5xx hiccups, 429 rate limits,
    // and other 4xx — is treated as transient so a temporary error never logs the
    // user out; the caller/background timer just retries.
    const transient = code !== 'invalid_grant';
    throw new KeycloakTokenError(
      parseTokenError(text) ?? `Keycloak token endpoint returned ${response.status}.`,
      transient,
      code,
    );
  }
  return (await response.json()) as TokenResponse;
}

function authUserFromToken(token: TokenResponse, previous?: AuthUser): AuthUser {
  const claims = decodeJwt(token.access_token) ?? decodeJwt(token.id_token);
  const sub = claims
    ? firstString(claims.sub, claims.preferred_username, claims.email, claims.sid)
    : null;
  if (!claims || !sub) {
    throw new Error('Keycloak token is missing user identity.');
  }

  const username = firstString(claims.preferred_username, claims.email, sub);
  return {
    sub,
    name: firstString(claims.name, username, previous?.name) ?? 'Keycloak user',
    email: firstString(claims.email, previous?.email) ?? undefined,
    roles: extractRoles(claims),
    accessToken: token.access_token,
    refreshToken: token.refresh_token ?? previous?.refreshToken,
    idToken: token.id_token ?? previous?.idToken,
    accessTokenExpiresAt: accessTokenExpiresAt(token, claims),
    // Resource-ownership: a restaurant operator's single restaurant, mapped from
    // the Keycloak `restaurant_id` user-attribute claim. Binds the restaurant
    // console to one restaurant. Absent for non-restaurant accounts.
    restaurantId:
      firstString(claims.restaurant_id, claims.restaurantId) ??
      previous?.restaurantId ??
      undefined,
  };
}

function accessTokenExpiresAt(
  token: Pick<TokenResponse, 'expires_in'> | undefined,
  claims: Record<string, unknown> | null,
): number | undefined {
  if (typeof claims?.exp === 'number') return claims.exp * 1000;
  if (typeof token?.expires_in === 'number') return Date.now() + token.expires_in * 1000;
  return undefined;
}

function parseTokenError(text: string): string | null {
  if (!text) return null;
  try {
    const body = JSON.parse(text) as { error?: unknown; error_description?: unknown };
    return firstString(body.error_description, body.error);
  } catch {
    return text;
  }
}

/** The OAuth2 `error` code (e.g. `invalid_grant`) if the body is a JSON error. */
function parseTokenErrorCode(text: string): string | undefined {
  if (!text) return undefined;
  try {
    const body = JSON.parse(text) as { error?: unknown };
    return typeof body.error === 'string' ? body.error : undefined;
  } catch {
    return undefined;
  }
}

function readSession(): OidcSession | null {
  const raw = sessionStorage.getItem(OIDC_SESSION_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as OidcSession;
    if (
      typeof parsed.state !== 'string' ||
      typeof parsed.codeVerifier !== 'string' ||
      typeof parsed.returnPath !== 'string' ||
      !ROLE_SET.has(parsed.appRole)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function extractRoles(claims: Record<string, unknown>): Role[] {
  const roles = new Set<Role>();
  addRoles(roles, claims.roles);

  const realmAccess = claims.realm_access;
  if (isRecord(realmAccess)) addRoles(roles, realmAccess.roles);

  const resourceAccess = claims.resource_access;
  if (isRecord(resourceAccess)) {
    const clientAccess = resourceAccess[KEYCLOAK_CLIENT_ID];
    if (isRecord(clientAccess)) addRoles(roles, clientAccess.roles);
  }

  return [...roles];
}

function addRoles(target: Set<Role>, value: unknown): void {
  if (!Array.isArray(value)) return;
  for (const role of value) {
    if (typeof role === 'string' && ROLE_SET.has(role)) {
      target.add(role as Role);
    }
  }
}

function decodeJwt(token: string | undefined): Record<string, unknown> | null {
  const payload = token?.split('.')[1];
  if (!payload) return null;
  try {
    const binary = window.atob(base64UrlToBase64(payload));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function randomBase64Url(byteCount: number): string {
  const bytes = new Uint8Array(byteCount);
  crypto.getRandomValues(bytes);
  return base64Url(bytes);
}

async function sha256Base64Url(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return base64Url(new Uint8Array(digest));
}

function base64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBase64(value: string): string {
  const padded = value.padEnd(value.length + ((4 - (value.length % 4)) % 4), '=');
  return padded.replace(/-/g, '+').replace(/_/g, '/');
}

function firstString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === 'string' && value.trim().length > 0) return value;
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}
