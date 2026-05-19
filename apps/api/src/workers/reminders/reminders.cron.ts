import { Injectable, Inject, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { and, isNull, lte } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { DRIZZLE } from '../../infra/database/database.module';
import * as schema from '../../db/schema';

@Injectable()
export class RemindersCron {
  private readonly logger = new Logger(RemindersCron.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
    @InjectQueue('reminders.fire') private readonly queue: Queue,
  ) {}

  // Sweep every 60s for notes whose remindAt has passed but remindedAt is still null.
  // This handles missed jobs on restart and jobs that fell through the cracks.
  @Cron('*/60 * * * * *')
  async sweepOverdue(): Promise<void> {
    const now = new Date();

    const overdue = await this.db
      .select({ id: schema.conversationNotes.id })
      .from(schema.conversationNotes)
      .where(
        and(
          lte(schema.conversationNotes.remindAt, now),
          isNull(schema.conversationNotes.remindedAt),
        ),
      )
      .limit(100);

    if (overdue.length === 0) return;

    this.logger.log(`Sweep: ${overdue.length} overdue reminder(s) found`);

    await Promise.all(
      overdue.map((n) =>
        this.queue.add(
          'fire',
          { noteId: n.id },
          {
            jobId: `note-${n.id}`,
            removeOnComplete: true,
            removeOnFail: false,
          },
        ),
      ),
    );
  }
}
