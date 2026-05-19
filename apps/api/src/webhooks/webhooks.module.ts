import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { WebhooksController } from './webhooks.controller';
import { InboundEventsRepository } from './inbound-events.repository';
import { ChannelsModule } from '../channels/channels.module';
import { DatabaseModule } from '../infra/database/database.module';

@Module({
  imports: [
    DatabaseModule,
    ChannelsModule,
    BullModule.registerQueue({ name: 'ingest.webhook.line' }),
  ],
  controllers: [WebhooksController],
  providers: [InboundEventsRepository],
  exports: [InboundEventsRepository],
})
export class WebhooksModule {}
