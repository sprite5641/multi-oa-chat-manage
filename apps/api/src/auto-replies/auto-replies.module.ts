import { Module } from '@nestjs/common';
import { DatabaseModule } from '../infra/database/database.module';
import { AutoRepliesController } from './auto-replies.controller';
import { AutoRepliesService } from './auto-replies.service';

@Module({
  imports: [DatabaseModule],
  controllers: [AutoRepliesController],
  providers: [AutoRepliesService],
  exports: [AutoRepliesService],
})
export class AutoRepliesModule {}
