import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Redis, type RedisOptions } from 'ioredis';
import { parseIntEnv } from '../../common/util/parse-int-env';

/**
 * The ioredis client, managed by Nest's DI container (mirrors how PrismaService
 * wraps PrismaClient in restaurant-service). Injected wherever raw Redis access
 * is needed.
 *
 * [ANTI-CRASH — Bước 4.1] ioredis emits an `'error'` event on every failed
 * (re)connect. Node's rule for EventEmitter: an `'error'` event with NO listener
 * is RE-THROWN as an uncaught exception — which kills the process (Docker sees
 * exit 1 and crash-loops). Attaching the `'error'` listener below is what keeps
 * the service alive through a Redis blip; the per-call try/catch in the
 * repository then turns a failed command into a clean 503 for that one request.
 */
@Injectable()
export class RedisService extends Redis implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);

  constructor(config: ConfigService) {
    super(RedisService.buildOptions(config));

    // The crash guard — see the class doc above.
    this.on('error', (err: Error) => {
      this.logger.error(`Redis connection error: ${err.message}`);
    });
    this.on('ready', () => this.logger.log('Redis connection ready.'));
    this.on('reconnecting', () => this.logger.warn('Reconnecting to Redis...'));
    this.on('end', () => this.logger.warn('Redis connection closed.'));
  }

  onModuleDestroy(): void {
    // Force-close on shutdown. disconnect() is immediate (no QUIT round-trip), so
    // it won't hang if Redis is already gone.
    this.disconnect();
  }

  private static buildOptions(config: ConfigService): RedisOptions {
    const base: RedisOptions = {
      // A command rejects after this instead of hanging forever during an outage,
      // so a stuck Redis surfaces as a 503 for that request — never a frozen socket.
      commandTimeout: parseIntEnv(config.get<string>('REDIS_COMMAND_TIMEOUT_MS'), 5000),
      maxRetriesPerRequest: 3,
      // Keep reconnecting in the BACKGROUND with a capped backoff (200ms → 2s).
      retryStrategy: (times: number) => Math.min(times * 200, 2000),
    };

    const url = config.get<string>('REDIS_URL');
    if (url && url.trim().length > 0) {
      const parsed = new URL(url);
      return {
        ...base,
        host: parsed.hostname,
        port: parseIntEnv(parsed.port || undefined, 6379),
        username: parsed.username || undefined,
        password: parsed.password || undefined,
      };
    }

    return {
      ...base,
      host: config.get<string>('REDIS_HOST', 'localhost'),
      port: parseIntEnv(config.get<string>('REDIS_PORT'), 6379),
    };
  }
}
