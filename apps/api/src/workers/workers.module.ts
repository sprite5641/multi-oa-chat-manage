import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { DatabaseModule } from '../infra/database/database.module';
import { RedisModule } from '../infra/redis/redis.module';
import { ChannelsModule } from '../channels/channels.module';
import { NormalizerService } from '../messages/normalizer.service';
import { PayloadMapperService } from '../messages/payload-mapper.service';
import { ContactsService } from '../contacts/contacts.service';
import { AssignmentService } from '../conversations/assignment.service';
import { IngestProcessor } from './ingest/ingest.processor';
import { OutboundProcessor } from './outbound/outbound.processor';
import { AttachmentsFetchProcessor } from './attachments/attachments-fetch.processor';
import { AttachmentsThumbnailProcessor } from './attachments/attachments-thumbnail.processor';

@Module({
  imports: [
    DatabaseModule,
    RedisModule,
    ChannelsModule,
    BullModule.registerQueue(
      { name: 'ingest.webhook.line' },
      { name: 'attachments.fetch' },
      { name: 'attachments.thumbnail' },
      { name: 'outbound.line.send' },
    ),
  ],
  providers: [
    NormalizerService,
    PayloadMapperService,
    ContactsService,
    AssignmentService,
    IngestProcessor,
    OutboundProcessor,
    AttachmentsFetchProcessor,
    AttachmentsThumbnailProcessor,
  ],
})
export class WorkersModule {}
