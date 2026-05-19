import { Processor, WorkerHost } from '@nestjs/bullmq'
import { Inject, Logger } from '@nestjs/common'
import { Job } from 'bullmq'
import { eq, and, inArray } from 'drizzle-orm'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import { DRIZZLE } from '../../infra/database/database.module'
import * as schema from '../../db/schema'
import { R2Service } from '../../infra/r2/r2.service'

interface ErasureJobData {
  tenantId: string
  contactId: string
  jobRecordId: string
}

@Processor('pdpa.erasure')
export class ErasureProcessor extends WorkerHost {
  private readonly logger = new Logger(ErasureProcessor.name)

  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly r2: R2Service,
  ) {
    super()
  }

  async process(job: Job<ErasureJobData>): Promise<void> {
    const { tenantId, contactId, jobRecordId } = job.data
    this.logger.log(`Starting PDPA erasure for contact ${contactId} in tenant ${tenantId}`)

    await this.db
      .update(schema.pdpaJobs)
      .set({ status: 'running' })
      .where(eq(schema.pdpaJobs.id, jobRecordId))

    // Collect R2 keys before deletion (needed for cleanup after DB commit)
    const convRows = await this.db
      .select({ id: schema.conversations.id })
      .from(schema.conversations)
      .where(
        and(
          eq(schema.conversations.tenantId, tenantId),
          eq(schema.conversations.contactId, contactId),
        ),
      )

    const convIds = convRows.map((c) => c.id)
    let r2KeysToDelete: string[] = []
    let deletedMessageIds: string[] = []

    if (convIds.length > 0) {
      const msgRows = await this.db
        .select({ id: schema.messages.id })
        .from(schema.messages)
        .where(
          and(
            eq(schema.messages.tenantId, tenantId),
            inArray(schema.messages.conversationId, convIds),
          ),
        )

      deletedMessageIds = msgRows.map((m) => m.id)

      if (deletedMessageIds.length > 0) {
        const attRows = await this.db
          .select({ r2Key: schema.messageAttachments.r2Key })
          .from(schema.messageAttachments)
          .where(
            and(
              eq(schema.messageAttachments.tenantId, tenantId),
              inArray(schema.messageAttachments.messageId, deletedMessageIds),
            ),
          )
        r2KeysToDelete = attRows.map((a) => a.r2Key)
      }
    }

    await this.db.transaction(async (tx) => {
      if (deletedMessageIds.length > 0) {
        await tx
          .delete(schema.messageAttachments)
          .where(
            and(
              eq(schema.messageAttachments.tenantId, tenantId),
              inArray(schema.messageAttachments.messageId, deletedMessageIds),
            ),
          )

        await tx
          .delete(schema.messages)
          .where(
            and(
              eq(schema.messages.tenantId, tenantId),
              inArray(schema.messages.id, deletedMessageIds),
            ),
          )
      }

      if (convIds.length > 0) {
        await tx
          .delete(schema.conversations)
          .where(
            and(
              eq(schema.conversations.tenantId, tenantId),
              inArray(schema.conversations.id, convIds),
            ),
          )
      }

      await tx
        .delete(schema.contacts)
        .where(and(eq(schema.contacts.tenantId, tenantId), eq(schema.contacts.id, contactId)))

      await tx.insert(schema.auditEvents).values({
        tenantId,
        actorKind: 'system',
        action: 'pdpa.erasure',
        resource: `contact:${contactId}`,
        metadata: {
          contactId,
          messagesDeleted: deletedMessageIds.length,
          conversationsDeleted: convIds.length,
          attachmentsDeleted: r2KeysToDelete.length,
          r2KeysDeleted: r2KeysToDelete,
          jobRecordId,
        },
        occurredAt: new Date(),
      })
    })

    if (r2KeysToDelete.length > 0) {
      await this.r2.deleteMany(r2KeysToDelete)
      this.logger.log(`Deleted ${r2KeysToDelete.length} R2 objects for contact ${contactId}`)
    }

    await this.db
      .update(schema.pdpaJobs)
      .set({ status: 'ready', completedAt: new Date() })
      .where(eq(schema.pdpaJobs.id, jobRecordId))

    this.logger.log(
      `PDPA erasure complete for contact ${contactId}: ` +
        `${deletedMessageIds.length} messages, ${convIds.length} conversations, ${r2KeysToDelete.length} R2 objects deleted`,
    )
  }
}
