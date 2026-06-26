import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { parseIntEnv } from '../../common/util/parse-int-env';
import { toMessage } from '../../common/util/to-message';
import { Cart, type CartSnapshot } from '../../domain/cart/cart.entity';
import { CartRepository } from '../../domain/cart/cart.repository';
import { RedisService } from '../redis/redis.service';

/** Redis key shape: `food_delivery:cart:{userId}` (Bước 4.2). */
const KEY_PREFIX = 'food_delivery:cart:';

/**
 * Redis adapter for the Cart repository port. Every command is wrapped so a
 * Redis outage becomes a clean 503 for that request instead of an unhandled
 * rejection (Bước 4.1). The aggregate is (de)serialized to/from a JSON string.
 */
@Injectable()
export class RedisCartRepository extends CartRepository {
  private readonly logger = new Logger(RedisCartRepository.name);
  private readonly ttlSeconds: number;

  constructor(
    private readonly redis: RedisService,
    config: ConfigService,
  ) {
    super();
    this.ttlSeconds = parseIntEnv(config.get<string>('CART_TTL_SECONDS'), 86400);
  }

  async load(userId: string): Promise<Cart> {
    const key = this.keyFor(userId);

    let data: string | null;
    try {
      data = await this.redis.get(key);
    } catch (error) {
      this.logger.error(`Lỗi đọc giỏ hàng (user ${userId}): ${toMessage(error)}`);
      throw new ServiceUnavailableException('Hệ thống cache đang gián đoạn.');
    }

    if (!data) return Cart.empty();

    try {
      const snapshot = JSON.parse(data) as CartSnapshot;
      return Cart.fromSnapshot(snapshot);
    } catch (error) {
      // A corrupt value must NOT 500 the user forever (until TTL). Self-heal:
      // treat it as empty so the next write overwrites it cleanly.
      this.logger.warn(
        `Giỏ hàng hỏng định dạng (user ${userId}), coi như rỗng: ${toMessage(error)}`,
      );
      return Cart.empty();
    }
  }

  async save(userId: string, cart: Cart): Promise<void> {
    const key = this.keyFor(userId);
    try {
      const value = JSON.stringify(cart.toSnapshot());
      // setex = SET + EXPIRE atomically. Re-applying the TTL on every write makes
      // it a sliding window: an active cart won't expire mid-session, while an
      // abandoned one still self-evicts so Redis RAM doesn't fill with junk.
      await this.redis.setex(key, this.ttlSeconds, value);
    } catch (error) {
      this.logger.error(`Lỗi lưu giỏ hàng (user ${userId}): ${toMessage(error)}`);
      throw new ServiceUnavailableException('Hệ thống cache đang gián đoạn.');
    }
  }

  async delete(userId: string): Promise<void> {
    try {
      await this.redis.del(this.keyFor(userId));
    } catch (error) {
      this.logger.error(`Lỗi xoá giỏ hàng (user ${userId}): ${toMessage(error)}`);
      throw new ServiceUnavailableException('Hệ thống cache đang gián đoạn.');
    }
  }

  async allUserIds(): Promise<string[]> {
    const userIds: string[] = [];
    const match = `${KEY_PREFIX}*`;
    let cursor = '0';
    try {
      // Non-blocking iteration (never KEYS, which blocks Redis under load).
      do {
        const [next, keys] = await this.redis.scan(
          cursor,
          'MATCH',
          match,
          'COUNT',
          200,
        );
        cursor = next;
        for (const key of keys) userIds.push(key.slice(KEY_PREFIX.length));
      } while (cursor !== '0');
    } catch (error) {
      this.logger.error(`Lỗi quét danh sách giỏ hàng: ${toMessage(error)}`);
      throw new ServiceUnavailableException('Hệ thống cache đang gián đoạn.');
    }
    return userIds;
  }

  private keyFor(userId: string): string {
    return `${KEY_PREFIX}${userId}`;
  }
}
