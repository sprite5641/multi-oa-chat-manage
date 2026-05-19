import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { and, eq, isNull } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { DRIZZLE } from '../../infra/database/database.module';
import * as schema from '../../db/schema';
import { RealtimeGateway } from '../../realtime/realtime.gateway';

interface ReminderJobData {
  noteId: string;
}

@Processor('reminders.fire')
export class RemindersProcessor extends WorkerHost {
  private readonly logger = new Logger(RemindersProcessor.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly gateway: RealtimeGateway,
  ) {
    super();
  }

  async process(job: Job<ReminderJobData>): Promise<void> {
    const { noteId } = job.data;

    const [note] = await this.db
      .select()
      .from(schema.conversationNotes)
      .where(
        and(
          eq(schema.conversationNotes.id, noteId),
          isNull(schema.conversationNotes.remindedAt),
        ),
      )
      .limit(1);

    if (!note) {
      this.logger.debug(`Reminder note ${noteId} not found or already fired`);
      return;
    }

    if (!note.remindAt) {
      this.logger.debug(`Note ${noteId} has no remindAt — skipping`);
      return;
    }

    await this.db
      .update(schema.conversationNotes)
      .set({ remindedAt: new Date() })
      .where(eq(schema.conversationNotes.id, noteId));

    this.gateway.server.to(`user:${note.authorUserId}`).emit('reminder:fire', {
      noteId: note.id,
      conversationId: note.conversationId,
      body: note.body,
      remindAt: note.remindAt,
    });

    this.logger.log(`Reminder fired for note ${noteId} to user ${note.authorUserId}`);
  }
}
