import { Module } from '@nestjs/common';
import { DatabaseModule } from '../infra/database/database.module';
import { AutoTagsController } from './auto-tags.controller';
import { AutoTagsService } from './auto-tags.service';
import { ExtractionService } from './extraction.service';

@Module({
  imports: [DatabaseModule],
  controllers: [AutoTagsController],
  providers: [AutoTagsService, ExtractionService],
  exports: [ExtractionService],
})
export class AutoTagsModule {}
