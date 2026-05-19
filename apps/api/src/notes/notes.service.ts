import { Injectable, Inject, NotFoundException, ForbiddenException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { and, desc, eq } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { DRIZZLE } from '../infra/database/database.module';
import * as schema from '../db/schema';
import type { CreateNoteInput, UpdateNoteInput } from './dto/note.dto';

@Injectable()
export class NotesService {
  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
    @InjectQueue('reminders.fire') private readonly remindersQueue: Queue,
  ) {}

  async list(tenantId: string, conversationId: string) {
    await this.assertConversationVisible(tenantId, conversationId);
    return this.db
      .select({
        id: schema.conversationNotes.id,
        body: schema.conversationNotes.body,
        authorUserId: schema.conversationNotes.authorUserId,
        remindAt: schema.conversationNotes.remindAt,
        remindedAt: schema.conversationNotes.remindedAt,
        createdAt: schema.conversationNotes.createdAt,
        updatedAt: schema.conversationNotes.updatedAt,
      })
      .from(schema.conversationNotes)
      .where(and(
        eq(schema.conversationNotes.tenantId, tenantId),
        eq(schema.conversationNotes.conversationId, conversationId),
      ))
      .orderBy(desc(schema.conversationNotes.createdAt));
  }

  async create(tenantId: string, userId: string, conversationId: string, input: CreateNoteInput) {
    await this.assertConversationVisible(tenantId, conversationId);
    const [row] = await this.db
      .insert(schema.conversationNotes)
      .values({
        tenantId,
        conversationId,
        authorUserId: userId,
        body: input.body,
        remindAt: input.remindAt ? new Date(input.remindAt) : null,
      })
      .returning();

    if (!row) throw new Error('Failed to insert note');
    if (row.remindAt) {
      await this.scheduleReminder(row.id, row.remindAt);
    }

    return row;
  }

  async update(tenantId: string, userId: string, id: string, input: UpdateNoteInput) {
    const note = await this.findOwned(tenantId, id);
    if (note.authorUserId !== userId) {
      throw new ForbiddenException('Cannot edit a note authored by someone else');
    }
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (input.body !== undefined) patch['body'] = input.body;
    if (input.remindAt !== undefined) {
      patch['remindAt'] = input.remindAt ? new Date(input.remindAt) : null;
      patch['remindedAt'] = null;
    }
    const [row] = await this.db
      .update(schema.conversationNotes)
      .set(patch)
      .where(and(
        eq(schema.conversationNotes.id, id),
        eq(schema.conversationNotes.tenantId, tenantId),
      ))
      .returning();

    if (!row) throw new NotFoundException('Note not found');
    if (input.remindAt !== undefined) {
      await this.cancelReminder(id);
      if (row.remindAt) {
        await this.scheduleReminder(row.id, row.remindAt);
      }
    }

    return row;
  }

  async remove(tenantId: string, userId: string, id: string) {
    const note = await this.findOwned(tenantId, id);
    if (note.authorUserId !== userId) {
      throw new ForbiddenException('Cannot delete a note authored by someone else');
    }
    await this.db
      .delete(schema.conversationNotes)
      .where(and(
        eq(schema.conversationNotes.id, id),
        eq(schema.conversationNotes.tenantId, tenantId),
      ));
    await this.cancelReminder(id);
    return { id };
  }

  private async findOwned(tenantId: string, id: string) {
    const [row] = await this.db
      .select()
      .from(schema.conversationNotes)
      .where(and(
        eq(schema.conversationNotes.id, id),
        eq(schema.conversationNotes.tenantId, tenantId),
      ))
      .limit(1);
    if (!row) throw new NotFoundException('Note not found');
    return row;
  }

  private async assertConversationVisible(tenantId: string, conversationId: string) {
    const [conv] = await this.db
      .select({ id: schema.conversations.id })
      .from(schema.conversations)
      .where(and(
        eq(schema.conversations.id, conversationId),
        eq(schema.conversations.tenantId, tenantId),
      ))
      .limit(1);
    if (!conv) throw new NotFoundException('Conversation not found');
  }

  private async scheduleReminder(noteId: string, remindAt: Date): Promise<void> {
    const delay = remindAt.getTime() - Date.now();
    if (delay <= 0) {
      // Already overdue — queue immediately; cron sweep will also catch it
      await this.remindersQueue.add(
        'fire',
        { noteId },
        { jobId: `note-${noteId}`, removeOnComplete: true, removeOnFail: false },
      );
      return;
    }
    await this.remindersQueue.add(
      'fire',
      { noteId },
      {
        jobId: `note-${noteId}`,
        delay,
        removeOnComplete: true,
        removeOnFail: false,
      },
    );
  }

  private async cancelReminder(noteId: string): Promise<void> {
    const job = await this.remindersQueue.getJob(`note-${noteId}`);
    if (job) {
      await job.remove();
    }
  }
}
