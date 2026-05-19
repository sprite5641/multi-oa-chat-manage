import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { DatabaseModule } from '../infra/database/database.module';
import { MessagesController } from './messages.controller';
import { PayloadMapperService } from './payload-mapper.service';

@Module({
  imports: [
    DatabaseModule,
    BullModule.registerQueue({ name: 'outbound.line.send' }),
  ],
  controllers: [MessagesController],
  providers: [PayloadMapperService],
  exports: [PayloadMapperService],
})
export class MessagesModule {}
