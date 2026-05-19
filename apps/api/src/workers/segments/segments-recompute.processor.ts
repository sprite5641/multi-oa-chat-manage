import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { SegmentsService } from '../../segments/segments.service';

export interface SegmentsRecomputeJobData {
  tenantId: string;
  contactId: string;
}

@Processor('segments.recompute', { concurrency: 3 })
export class SegmentsRecomputeProcessor extends WorkerHost {
  private readonly logger = new Logger(SegmentsRecomputeProcessor.name);

  constructor(private readonly segments: SegmentsService) {
    super();
  }

  async process(job: Job<SegmentsRecomputeJobData>): Promise<void> {
    const { tenantId, contactId } = job.data;
    this.logger.debug(`Recomputing segments for contact ${contactId} (tenant ${tenantId})`);
    try {
      await this.segments.recomputeContact(tenantId, contactId);
    } catch (err) {
      this.logger.error(
        `Failed to recompute segments for contact ${contactId}: ${String(err)}`,
      );
      throw err;
    }
  }
}
