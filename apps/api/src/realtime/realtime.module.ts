import { Module } from '@nestjs/common';
import { RedisModule } from '../infra/redis/redis.module';
import { RealtimeGateway } from './realtime.gateway';
import { PresenceService } from './presence.service';
import { TypingService } from './typing.service';

@Module({
  imports: [RedisModule],
  providers: [RealtimeGateway, PresenceService, TypingService],
  exports: [RealtimeGateway, PresenceService, TypingService],
})
export class RealtimeModule {}
