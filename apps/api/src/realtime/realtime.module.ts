import { Module } from '@nestjs/common';
import { RedisModule } from '../infra/redis/redis.module';
import { RealtimeGateway } from './realtime.gateway';

@Module({
  imports: [RedisModule],
  providers: [RealtimeGateway],
  exports: [RealtimeGateway],
})
export class RealtimeModule {}
