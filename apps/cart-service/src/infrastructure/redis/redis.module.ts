import { Module } from '@nestjs/common';
import { RedisService } from './redis.service';

/** Owns the single shared ioredis connection. */
@Module({
  providers: [RedisService],
  exports: [RedisService],
})
export class RedisModule {}
