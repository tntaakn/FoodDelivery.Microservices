import { Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { createProxyMiddleware, type RequestHandler } from 'http-proxy-middleware';
import type { AuthedRequest } from '../jwt-user.interface';

export interface ProxyTarget {
  /** Human-readable name used in logs and error messages. */
  name: string;
  /** Downstream base URL, e.g. `http://restaurant-service:5001`. */
  target: string;
  /** Cap (ms) on waiting for the upstream — a hung upstream is aborted -> 502. */
  timeoutMs: number;
}

/** Identity headers the gateway owns. Stripped from every inbound request. */
const IDENTITY_HEADERS = [
  'x-user-id',
  'x-user-email',
  'x-user-roles',
  'x-restaurant-id',
] as const;

/**
 * A header value is only safe to forward if it is a non-empty string with no
 * control chars (CR/LF would crash Node's setHeader with ERR_INVALID_CHAR, and
 * CR/LF could also enable header injection downstream).
 */
function safeHeaderValue(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length === 0) return undefined;
  if (/[\x00-\x1f\x7f]/.test(value)) return undefined;
  return value;
}

/**
 * Builds an `http-proxy-middleware` handler that:
 *  - streams the request body untouched (the gateway boots with `bodyParser: false`,
 *    otherwise the parsed/buffered body would break POST/PUT proxying),
 *  - enforces the gateway TRUST BOUNDARY for identity headers — a client can never
 *    spoof `x-user-*`; only a verified JWT injects them, and only after sanitizing,
 *  - keeps the full `/api/v1/...` path (NestJS mounts via Express `app.use(prefix)`
 *    which strips the prefix from `req.url`, so we forward `req.originalUrl`), and
 *  - turns a dead OR hung upstream into a clean 502 instead of a stuck socket.
 */
export function buildProxy({ name, target, timeoutMs }: ProxyTarget): RequestHandler {
  const logger = new Logger(`Proxy:${name}`);

  return createProxyMiddleware({
    target,
    changeOrigin: true,
    // Without this, an upstream that accepts the connection but never responds
    // (overload, deadlock, GC pause) would hold the client socket open forever.
    // proxyTimeout firing calls proxyReq.abort() -> surfaces via on.error as 502.
    // (We deliberately do NOT set the incoming-socket `timeout` too: combining
    // the two races the response and yields a reset socket instead of a 502.)
    proxyTimeout: timeoutMs,
    pathRewrite: (_path, req) => (req as unknown as Request).originalUrl,
    on: {
      proxyReq: (proxyReq, req) => {
        // TRUST BOUNDARY: drop any client-supplied identity headers first...
        for (const h of IDENTITY_HEADERS) proxyReq.removeHeader(h);

        // ...then inject identity ONLY from the verified token, sanitized.
        // This listener fires OUTSIDE the Express request call stack, so an
        // unhandled throw here would crash the process rather than 500 a request
        // — hence the try/catch belt-and-braces on top of value sanitizing.
        try {
          const user = (req as AuthedRequest).user;
          if (!user) return;
          const id = safeHeaderValue(user.sub);
          if (id) proxyReq.setHeader('x-user-id', id);
          const email = safeHeaderValue(user.email);
          if (email) proxyReq.setHeader('x-user-email', email);
          if (Array.isArray(user.roles)) {
            const roles = user.roles.map(safeHeaderValue).filter((r): r is string => r !== undefined);
            if (roles.length) proxyReq.setHeader('x-user-roles', roles.join(','));
          }
          // Restaurant resource-ownership, from the verified token only.
          const restaurantId = safeHeaderValue(user.restaurantId);
          if (restaurantId) proxyReq.setHeader('x-restaurant-id', restaurantId);
        } catch (e) {
          logger.error(`Failed to set identity headers: ${(e as Error).message}`);
        }
      },
      error: (err, _req, res) => {
        logger.error(`Upstream '${name}' (${target}) error: ${err.message}`);
        const response = res as unknown as Response;
        if (typeof response.status === 'function' && !response.headersSent) {
          response.status(502).json({
            statusCode: 502,
            error: 'Bad Gateway',
            message: `The '${name}' service is temporarily unavailable.`,
          });
        }
      },
    },
  });
}
