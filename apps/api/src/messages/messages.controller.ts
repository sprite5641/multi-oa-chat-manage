import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  Query,
  UseGuards,
  BadRequestException,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { sql, eq, and, lt } from 'drizzle-orm';
import { Inject } from '@nestjs/common';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { DRIZZLE } from '../infra/database/database.module';
import { TenantGuard } from '../common/guards/tenant.guard';
import { CurrentTenant } from '../common/decorators/current-tenant.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { SessionUser } from '@oa-chat-center/shared-types';
import * as schema from '../db/schema';
import { SendMessageSchema } from './dto/send-message.dto';

@Controller('api/v1/conversations/:conversationId/messages')
@UseGuards(TenantGuard)
export class MessagesController {
  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
    @InjectQueue('outbound.line.send') private readonly outboundQueue: Queue,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async send(
    @Param('conversationId') conversationId: string,
    @Body() body: unknown,
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: SessionUser,
  ) {
    const parsed = SendMessageSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());

    const { clientMessageId, contentType, content } = parsed.data;

    // Verify conversation belongs to tenant
    const [conv] = await this.db
      .select({ id: schema.conversations.id, channelId: schema.conversations.channelId })
      .from(schema.conversations)
      .where(and(
        eq(schema.conversations.id, conversationId),
        eq(schema.conversations.tenantId, tenantId),
      ))
      .limit(1);
    if (!conv) throw new BadRequestException('Conversation not found');

    // Claim next seq atomically
    const seqRows = await this.db.execute<{ next_seq: string }>(
      sql`UPDATE conversations SET next_seq = next_seq + 1, updated_at = now()
          WHERE id = ${conversationId} RETURNING next_seq`,
    );
    const seq = parseInt(seqRows[0]?.next_seq ?? '1', 10);

    // Insert message idempotently on (conversation_id, client_message_id)
    const [msg] = await this.db
      .insert(schema.messages)
      .values({
        tenantId,
        conversationId,
        seq,
        direction: 'outbound',
        senderType: 'agent',
        senderId: user.id,
        contentType,
        content,
        clientMessageId,
        status: 'queued',
      })
      .onConflictDoNothing()
      .returning();

    // If conflict: fetch existing row to return canonical ID
    if (!msg) {
      const [existing] = await this.db
        .select({ id: schema.messages.id, status: schema.messages.status })
        .from(schema.messages)
        .where(and(
          eq(schema.messages.conversationId, conversationId),
          eq(schema.messages.clientMessageId, clientMessageId),
        ))
        .limit(1);
      return { id: existing?.id, status: existing?.status };
    }

    // Enqueue outbound send job (jobId for idempotency)
    await this.outboundQueue.add(
      'send',
      { messageId: msg.id },
      {
        jobId: `outbound-${msg.id}`,
        attempts: 5,
        backoff: { type: 'exponential', delay: 2000 },
      },
    );

    return { id: msg.id, status: msg.status };
  }

  @Get()
  async list(
    @Param('conversationId') conversationId: string,
    @Query('cursor') cursor: string | undefined,
    @Query('limit') limitStr: string | undefined,
    @CurrentTenant() tenantId: string,
  ) {
    const limit = Math.min(parseInt(limitStr ?? '50', 10) || 50, 100);

    // Verify conversation belongs to tenant
    const [conv] = await this.db
      .select({ id: schema.conversations.id })
      .from(schema.conversations)
      .where(and(
        eq(schema.conversations.id, conversationId),
        eq(schema.conversations.tenantId, tenantId),
      ))
      .limit(1);
    if (!conv) throw new BadRequestException('Conversation not found');

    const conditions = [eq(schema.messages.conversationId, conversationId)];
    if (cursor) {
      conditions.push(lt(schema.messages.seq, parseInt(cursor, 10)));
    }

    const rows = await this.db
      .select()
      .from(schema.messages)
      .where(and(...conditions))
      .orderBy(sql`seq DESC`)
      .limit(limit);

    const nextCursor = rows.length === limit ? String(rows[rows.length - 1]?.seq) : null;
    return { data: rows, nextCursor };
  }

  @Post(':messageId/retry')
  @HttpCode(HttpStatus.OK)
  async retry(
    @Param('messageId') messageId: string,
    @CurrentTenant() tenantId: string,
  ) {
    const [msg] = await this.db
      .select({ id: schema.messages.id, status: schema.messages.status, conversationId: schema.messages.conversationId })
      .from(schema.messages)
      .where(and(
        eq(schema.messages.id, messageId),
        eq(schema.messages.tenantId, tenantId),
      ))
      .limit(1);

    if (!msg) throw new BadRequestException('Message not found');
    if (msg.status !== 'failed') throw new BadRequestException('Only failed messages can be retried');

    await this.db
      .update(schema.messages)
      .set({ status: 'queued', failureReason: null })
      .where(eq(schema.messages.id, messageId));

    await this.outboundQueue.add(
      'send',
      { messageId },
      {
        jobId: `outbound-retry-${messageId}-${Date.now()}`,
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
      },
    );

    return { id: messageId, status: 'queued' };
  }
}
