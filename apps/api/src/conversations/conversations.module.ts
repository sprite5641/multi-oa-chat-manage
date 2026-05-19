import { Module } from '@nestjs/common';
import { DatabaseModule } from '../infra/database/database.module';
import { ConversationsController } from './conversations.controller';
import { ConversationsService } from './conversations.service';
import { AssignmentService } from './assignment.service';

@Module({
  imports: [DatabaseModule],
  controllers: [ConversationsController],
  providers: [ConversationsService, AssignmentService],
  exports: [ConversationsService, AssignmentService],
})
export class ConversationsModule {}
