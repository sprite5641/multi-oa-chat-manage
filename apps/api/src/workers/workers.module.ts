import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { DatabaseModule } from '../infra/database/database.module';
import { RedisModule } from '../infra/redis/redis.module';
import { ChannelsModule } from '../channels/channels.module';
import { AutoTagsModule } from '../auto-tags/auto-tags.module';
import { AutoRepliesModule } from '../auto-replies/auto-replies.module';
import { SegmentsModule } from '../segments/segments.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { NormalizerService } from '../messages/normalizer.service';
import { PayloadMapperService } from '../messages/payload-mapper.service';
import { ContactsService } from '../contacts/contacts.service';
import { AssignmentService } from '../conversations/assignment.service';
import { IngestProcessor } from './ingest/ingest.processor';
import { OutboundProcessor } from './outbound/outbound.processor';
import { AttachmentsFetchProcessor } from './attachments/attachments-fetch.processor';
import { AttachmentsThumbnailProcessor } from './attachments/attachments-thumbnail.processor';
import { BroadcastProcessor } from './broadcast/broadcast.processor';
import { RemindersProcessor } from './reminders/reminders.processor';
import { RemindersCron } from './reminders/reminders.cron';
import { SegmentsRecomputeProcessor } from './segments/segments-recompute.processor';

@Module({
  imports: [
    DatabaseModule,
    RedisModule,
    ChannelsModule,
    AutoTagsModule,
    AutoRepliesModule,
    SegmentsModule,
    RealtimeModule,
    BullModule.registerQueue(
      { name: 'ingest.webhook.line' },
      { name: 'attachments.fetch' },
      { name: 'attachments.thumbnail' },
      { name: 'outbound.line.send' },
      { name: 'broadcast.line.send' },
      { name: 'reminders.fire' },
      { name: 'segments.recompute' },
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
    BroadcastProcessor,
    RemindersProcessor,
    RemindersCron,
    SegmentsRecomputeProcessor,
  ],
})
export class WorkersModule {}
