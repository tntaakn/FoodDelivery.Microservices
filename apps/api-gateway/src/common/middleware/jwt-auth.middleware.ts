import { Injectable, Logger, NestMiddleware } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { NextFunction, Response } from 'express';
import type { AuthedRequest, JwtUser } from '../jwt-user.interface';

const KEYCLOAK_CACHE_TTL_MS = 5 * 60 * 1000;
const APP_ROLES = new Set(['admin', 'customer', 'restaurant', 'shipper']);

interface JwtHeader {
  alg?: string;
  kid?: string;
}

interface JwksKey {
  kid?: string;
  kty?: string;
  x5c?: string[];
}

interface JwksResponse {
  keys?: JwksKey[];
}

interface JwksCache {
  expiresAt: number;
  pemsByKid: Map<string, string>;
  fallbackPem: string | null;
}

/**
 * Verifies the `Authorization: Bearer <token>` header and attaches the decoded
 * payload to `req.user`. Only mounted on PROTECTED routes (see AppModule).
 *
 * We respond with 401 directly instead of throwing an HttpException: exceptions
 * thrown from NestJS middleware do not reliably reach the global exception
 * filter (middleware runs ahead of the router pipeline), so a direct response
 * is the deterministic choice for an edge gateway.
 */
@Injectable()
export class JwtAuthMiddleware implements NestMiddleware {
  private readonly logger = new Logger(JwtAuthMiddleware.name);
  private readonly keycloakIssuer: string | undefined;
  private readonly keycloakJwksUri: string | undefined;
  private readonly keycloakClientId: string | undefined;
  private jwksCache: JwksCache | null = null;

  constructor(
    private readonly jwt: JwtService,
    config: ConfigService,
  ) {
    this.keycloakIssuer = config.get<string>('KEYCLOAK_ISSUER');
    this.keycloakJwksUri =
      config.get<string>('KEYCLOAK_JWKS_URI') ??
      (this.keycloakIssuer
        ? `${this.keycloakIssuer.replace(/\/+$/, '')}/protocol/openid-connect/certs`
        : undefined);
    this.keycloakClientId = config.get<string>('KEYCLOAK_CLIENT_ID');
  }

  async use(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
    const header = req.headers.authorization;

    if (!header || !header.startsWith('Bearer ')) {
      this.unauthorized(res, 'Missing or malformed Authorization header.');
      return;
    }

    const token = header.slice('Bearer '.length).trim();

    const user = (await this.verifyDevToken(token)) ?? (await this.verifyKeycloakToken(token));
    if (!user) {
      this.unauthorized(res, 'Invalid or expired token.');
      return;
    }

    req.user = user;
    next();
  }

  private async verifyDevToken(token: string): Promise<JwtUser | null> {
    let payload: unknown;
    try {
      payload = this.jwt.verify(token);
    } catch {
      return null;
    }

    // jwt.verify is typed loosely (it can even return a string). Validate the
    // shape at the trust boundary BEFORE we stamp this identity onto x-user-*
    // headers downstream — a missing/malformed claim must be a clean 401, never
    // an undefined value that later crashes the proxy's setHeader.
    return this.toJwtUser(payload);
  }

  private async verifyKeycloakToken(token: string): Promise<JwtUser | null> {
    if (!this.keycloakIssuer || !this.keycloakJwksUri) return null;

    const header = decodeJwtPart<JwtHeader>(token, 0);
    if (!header || header.alg !== 'RS256') return null;

    try {
      const pem = await this.getKeycloakPem(header.kid);
      if (!pem) return null;

      const payload = this.jwt.verify(token, {
        secret: pem,
        algorithms: ['RS256'],
        issuer: this.keycloakIssuer,
      });

      return this.toKeycloakUser(payload);
    } catch (error) {
      this.logger.warn(`Keycloak token verification failed: ${(error as Error).message}`);
      return null;
    }
  }

  private async getKeycloakPem(kid: string | undefined): Promise<string | null> {
    const now = Date.now();
    if (!this.jwksCache || this.jwksCache.expiresAt <= now) {
      this.jwksCache = await this.fetchJwks();
    }

    if (kid) {
      return this.jwksCache.pemsByKid.get(kid) ?? null;
    }
    return this.jwksCache.fallbackPem;
  }

  private async fetchJwks(): Promise<JwksCache> {
    if (!this.keycloakJwksUri) {
      return { expiresAt: Date.now() + KEYCLOAK_CACHE_TTL_MS, pemsByKid: new Map(), fallbackPem: null };
    }

    const response = await fetch(this.keycloakJwksUri);
    if (!response.ok) {
      throw new Error(`JWKS endpoint returned ${response.status}`);
    }

    const body = (await response.json()) as JwksResponse;
    const pemsByKid = new Map<string, string>();
    let fallbackPem: string | null = null;

    for (const key of body.keys ?? []) {
      const cert = key.kty === 'RSA' ? key.x5c?.[0] : undefined;
      if (!cert) continue;
      const pem = certificateToPem(cert);
      if (!fallbackPem) fallbackPem = pem;
      if (key.kid) pemsByKid.set(key.kid, pem);
    }

    return {
      expiresAt: Date.now() + KEYCLOAK_CACHE_TTL_MS,
      pemsByKid,
      fallbackPem,
    };
  }

  /** Returns the payload as a JwtUser only if it is a well-formed identity. */
  private toJwtUser(payload: unknown): JwtUser | null {
    if (typeof payload !== 'object' || payload === null) return null;
    const claims = payload as Record<string, unknown>;
    if (typeof claims.sub !== 'string' || claims.sub.length === 0) return null;
    if (claims.email !== undefined && typeof claims.email !== 'string') return null;
    if (
      claims.roles !== undefined &&
      !(Array.isArray(claims.roles) && claims.roles.every((r) => typeof r === 'string'))
    ) {
      return null;
    }
    const user = claims as JwtUser;
    const restaurantId = firstString(claims.restaurantId, claims.restaurant_id);
    if (restaurantId) user.restaurantId = restaurantId;
    return user;
  }

  private toKeycloakUser(payload: unknown): JwtUser | null {
    if (typeof payload !== 'object' || payload === null) return null;
    const claims = payload as Record<string, unknown>;
    const sub = firstString(
      claims.sub,
      claims.preferred_username,
      claims.email,
      claims.sid,
    );
    if (!sub) return null;
    if (this.keycloakClientId && claims.azp !== this.keycloakClientId) return null;
    if (claims.email !== undefined && typeof claims.email !== 'string') return null;

    return {
      sub,
      email: typeof claims.email === 'string' ? claims.email : undefined,
      roles: extractKeycloakRoles(claims, this.keycloakClientId),
      // Resource-ownership claim mapped from the user's `restaurantId` attribute
      // (see the Keycloak realm protocol mapper). Forwarded as x-restaurant-id.
      restaurantId: firstString(claims.restaurant_id, claims.restaurantId) ?? undefined,
    };
  }

  private unauthorized(res: Response, message: string): void {
    res.status(401).json({ statusCode: 401, error: 'Unauthorized', message });
  }
}

function extractKeycloakRoles(
  claims: Record<string, unknown>,
  clientId: string | undefined,
): string[] {
  const roles = new Set<string>();
  addRoles(roles, claims.roles);

  const realmAccess = claims.realm_access;
  if (isRecord(realmAccess)) addRoles(roles, realmAccess.roles);

  const resourceAccess = claims.resource_access;
  if (clientId && isRecord(resourceAccess)) {
    const clientAccess = resourceAccess[clientId];
    if (isRecord(clientAccess)) addRoles(roles, clientAccess.roles);
  }

  return [...roles].filter((role) => APP_ROLES.has(role));
}

function addRoles(target: Set<string>, value: unknown): void {
  if (!Array.isArray(value)) return;
  for (const role of value) {
    if (typeof role === 'string') target.add(role);
  }
}

function decodeJwtPart<T>(token: string, index: number): T | null {
  const part = token.split('.')[index];
  if (!part) return null;
  try {
    const json = Buffer.from(base64UrlToBase64(part), 'base64').toString('utf8');
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

function base64UrlToBase64(value: string): string {
  const padded = value.padEnd(value.length + ((4 - (value.length % 4)) % 4), '=');
  return padded.replace(/-/g, '+').replace(/_/g, '/');
}

function certificateToPem(cert: string): string {
  const lines = cert.match(/.{1,64}/g) ?? [];
  return `-----BEGIN CERTIFICATE-----\n${lines.join('\n')}\n-----END CERTIFICATE-----`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function firstString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === 'string' && value.trim().length > 0) return value;
  }
  return null;
}
