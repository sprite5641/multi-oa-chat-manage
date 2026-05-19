import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { SearchService, MessageDocument } from '../../search/search.service';

export interface SearchIndexJobData {
  docs: MessageDocument[];
}

// Outbox pattern: ingest/outbound processors enqueue search.index jobs here.
// Processor batches up to 100 docs per upsert to reduce Meili write-path latency.
@Processor('search.index', { concurrency: 5 })
export class SearchIndexProcessor extends WorkerHost {
  private readonly logger = new Logger(SearchIndexProcessor.name);

  constructor(private readonly search: SearchService) {
    super();
  }

  async process(job: Job<SearchIndexJobData>): Promise<void> {
    const { docs } = job.data;
    if (!docs?.length) return;

    // Batch cap enforced at enqueue time; processor trusts the payload
    await this.search.indexDocuments(docs);
    this.logger.debug(`Indexed ${docs.length} message(s) into Meilisearch`);
  }
}
