import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { MeilisearchModule } from './meilisearch.module';
import { SearchService } from './search.service';
import { SearchController } from './search.controller';
import { SearchIndexProcessor } from '../workers/search/search-index.processor';

@Module({
  imports: [
    MeilisearchModule,
    BullModule.registerQueue({ name: 'search.index' }),
  ],
  controllers: [SearchController],
  providers: [SearchService, SearchIndexProcessor],
  exports: [SearchService],
})
export class SearchModule {}
