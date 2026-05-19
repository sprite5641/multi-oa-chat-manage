import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { DatabaseModule } from '../infra/database/database.module';
import { RedisModule } from '../infra/redis/redis.module';
import { NormalizerService } from '../messages/normalizer.service';
import { ContactsService } from '../contacts/contacts.service';
import { AssignmentService } from '../conversations/assignment.service';
import { IngestProcessor } from './ingest/ingest.processor';

@Module({
  imports: [
    DatabaseModule,
    RedisModule,
    BullModule.registerQueue(
      { name: 'ingest.webhook.line' },
      { name: 'attachments.fetch' },
    ),
  ],
  providers: [
    NormalizerService,
    ContactsService,
    AssignmentService,
    IngestProcessor,
  ],
})
export class WorkersModule {}
