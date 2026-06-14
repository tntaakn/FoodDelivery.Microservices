import { Module } from '@nestjs/common';
import { CartRepository } from '../../domain/cart/cart.repository';
import { RedisModule } from '../redis/redis.module';
import { RedisCartRepository } from './redis-cart.repository';

/**
 * Binds the Cart repository PORT (abstract class) to its Redis adapter, so the
 * application layer depends only on the port — never on ioredis.
 */
@Module({
  imports: [RedisModule],
  providers: [{ provide: CartRepository, useClass: RedisCartRepository }],
  exports: [CartRepository],
})
export class PersistenceModule {}
