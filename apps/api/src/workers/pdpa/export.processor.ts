import { Processor, WorkerHost } from '@nestjs/bullmq'
import { Inject, Logger } from '@nestjs/common'
import { Job } from 'bullmq'
import { mkdirSync, rmSync, writeFileSync, readFileSync } from 'fs'
import { join } from 'path'
import { tmpdir } from 'os'
import * as tar from 'tar'
import { eq } from 'drizzle-orm'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import { DRIZZLE } from '../../infra/database/database.module'
import * as schema from '../../db/schema'
import { R2Service } from '../../infra/r2/r2.service'

interface ExportJobData {
  tenantId: string
  jobRecordId: string
}

@Processor('pdpa.export')
export class ExportProcessor extends WorkerHost {
  private readonly logger = new Logger(ExportProcessor.name)

  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly r2: R2Service,
  ) {
    super()
  }

  async process(job: Job<ExportJobData>): Promise<void> {
    const { tenantId, jobRecordId } = job.data
    const workDir = join(tmpdir(), `pdpa-export-${tenantId}-${Date.now()}`)
    mkdirSync(workDir, { recursive: true })

    try {
      await this.db
        .update(schema.pdpaJobs)
        .set({ status: 'running' })
        .where(eq(schema.pdpaJobs.id, jobRecordId))

      await this.writeNdjson(workDir, 'tenants.ndjson', () =>
        this.db.select().from(schema.tenants).where(eq(schema.tenants.id, tenantId)),
      )

      // Channels — redact encrypted secrets
      const channelRows = await this.db
        .select({
          id: schema.channels.id,
          tenantId: schema.channels.tenantId,
          lineChannelId: schema.channels.lineChannelId,
          displayName: schema.channels.displayName,
          status: schema.channels.status,
          webhookHash: schema.channels.webhookHash,
          createdAt: schema.channels.createdAt,
        })
        .from(schema.channels)
        .where(eq(schema.channels.tenantId, tenantId))
      this.writeNdjsonRows(workDir, 'channels.ndjson', channelRows)

      await this.writeNdjson(workDir, 'contacts.ndjson', () =>
        this.db.select().from(schema.contacts).where(eq(schema.contacts.tenantId, tenantId)),
      )

      await this.writeNdjson(workDir, 'conversations.ndjson', () =>
        this.db
          .select()
          .from(schema.conversations)
          .where(eq(schema.conversations.tenantId, tenantId)),
      )

      await this.writeNdjson(workDir, 'messages.ndjson', () =>
        this.db.select().from(schema.messages).where(eq(schema.messages.tenantId, tenantId)),
      )

      const attachmentRows = await this.db
        .select()
        .from(schema.messageAttachments)
        .where(eq(schema.messageAttachments.tenantId, tenantId))
      this.writeNdjsonRows(workDir, 'attachments.ndjson', attachmentRows)

      // Generate signed URLs for each attachment (7-day)
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString()
      const signedCsvLines = ['r2_key,signed_url,expires_at']
      for (const att of attachmentRows) {
        const signedUrl = await this.r2.presignedGet(att.r2Key, 7 * 24 * 60 * 60)
        signedCsvLines.push(`${att.r2Key},${signedUrl},${expiresAt}`)
      }
      writeFileSync(join(workDir, 'attachments-signed.csv'), signedCsvLines.join('\n'), 'utf-8')

      // Tar+gzip the work directory
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
      const filename = `tenant-export-${tenantId}-${timestamp}.tar.gz`
      const tarPath = join(tmpdir(), filename)
      await tar.create({ gzip: true, file: tarPath, cwd: workDir }, ['.'])

      // Upload archive to R2
      const r2Key = `exports/${tenantId}/${filename}`
      await this.r2.upload(r2Key, readFileSync(tarPath), 'application/gzip')

      // 7-day signed download URL
      const downloadUrl = await this.r2.presignedGet(r2Key, 7 * 24 * 60 * 60)

      await this.db
        .update(schema.pdpaJobs)
        .set({ status: 'ready', downloadUrl, completedAt: new Date() })
        .where(eq(schema.pdpaJobs.id, jobRecordId))

      this.logger.log(`Export complete for tenant ${tenantId}: ${r2Key}`)
    } catch (err) {
      await this.db
        .update(schema.pdpaJobs)
        .set({ status: 'failed', completedAt: new Date() })
        .where(eq(schema.pdpaJobs.id, jobRecordId))
      throw err
    } finally {
      rmSync(workDir, { recursive: true, force: true })
    }
  }

  private async writeNdjson<T>(
    dir: string,
    filename: string,
    query: () => Promise<T[]>,
  ): Promise<void> {
    const rows = await query()
    this.writeNdjsonRows(dir, filename, rows)
  }

  private writeNdjsonRows<T>(dir: string, filename: string, rows: T[]): void {
    writeFileSync(
      join(dir, filename),
      rows.map((r) => JSON.stringify(r)).join('\n') + '\n',
      'utf-8',
    )
  }
}
