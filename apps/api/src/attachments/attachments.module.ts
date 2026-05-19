import { Module } from '@nestjs/common';
import { DatabaseModule } from '../infra/database/database.module';
import { ChannelsModule } from '../channels/channels.module';
import { AttachmentsController } from './attachments.controller';

@Module({
  imports: [DatabaseModule, ChannelsModule],
  controllers: [AttachmentsController],
})
export class AttachmentsModule {}
