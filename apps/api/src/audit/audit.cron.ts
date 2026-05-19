import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { AuditService } from './audit.service';

@Injectable()
export class AuditCron {
  private readonly logger = new Logger(AuditCron.name);

  constructor(private readonly audit: AuditService) {}

  // Runs at 00:00 on the 25th of each month to pre-create next month's partition
  @Cron('0 0 25 * *')
  async createNextMonthPartition() {
    this.logger.log('Creating next-month audit_events partition');
    await this.audit.createNextMonthPartition();
    this.logger.log('Partition created');
  }
}
