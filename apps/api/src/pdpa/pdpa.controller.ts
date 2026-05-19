import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  HttpCode,
  HttpStatus,
  ConflictException,
  NotFoundException,
  Inject,
} from '@nestjs/common'
import { InjectQueue } from '@nestjs/bullmq'
import { Queue } from 'bullmq'
import { eq, and } from 'drizzle-orm'
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js'
import { Roles } from '../common/decorators/roles.decorator'
import { CurrentTenant } from '../common/decorators/current-tenant.decorator'
import { DRIZZLE } from '../infra/database/database.module'
import * as schema from '../db/schema'

class CreateExportDto {}
class CreateErasureDto {
  contactId!: string
  reason!: string
}

@Controller('api/v1/pdpa')
@Roles('owner', 'admin')
export class PdpaController {
  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
    @InjectQueue('pdpa.export') private readonly exportQueue: Queue,
    @InjectQueue('pdpa.erasure') private readonly erasureQueue: Queue,
  ) {}

  /** Enqueue tenant data export — one active export per tenant */
  @Post('exports')
  @HttpCode(HttpStatus.ACCEPTED)
  async createExport(@CurrentTenant() tenantId: string) {
    const running = await this.db
      .select()
      .from(schema.pdpaJobs)
      .where(
        and(
          eq(schema.pdpaJobs.tenantId, tenantId),
          eq(schema.pdpaJobs.kind, 'export'),
          eq(schema.pdpaJobs.status, 'running'),
        ),
      )
      .limit(1)

    if (running.length > 0) {
      throw new ConflictException('An export is already in progress for this tenant')
    }

    const [record] = await this.db
      .insert(schema.pdpaJobs)
      .values({ tenantId, kind: 'export', status: 'queued' })
      .returning()

    await this.exportQueue.add(
      'export',
      { tenantId, jobRecordId: record!.id },
      { jobId: record!.id, attempts: 3, backoff: { type: 'exponential', delay: 5000 } },
    )

    return { id: record!.id, status: 'queued' }
  }

  /** Get export job status + download URL when ready */
  @Get('exports/:id')
  async getExport(@Param('id') id: string, @CurrentTenant() tenantId: string) {
    const [record] = await this.db
      .select()
      .from(schema.pdpaJobs)
      .where(and(eq(schema.pdpaJobs.id, id), eq(schema.pdpaJobs.tenantId, tenantId)))
      .limit(1)

    if (!record) throw new NotFoundException('Export job not found')

    return {
      id: record.id,
      status: record.status,
      downloadUrl: record.downloadUrl ?? null,
      createdAt: record.createdAt,
      completedAt: record.completedAt ?? null,
    }
  }

  /** Enqueue per-contact erasure */
  @Post('erasures')
  @HttpCode(HttpStatus.ACCEPTED)
  async createErasure(@Body() dto: CreateErasureDto, @CurrentTenant() tenantId: string) {
    const [record] = await this.db
      .insert(schema.pdpaJobs)
      .values({
        tenantId,
        kind: 'erasure',
        status: 'queued',
        metadata: { contactId: dto.contactId, reason: dto.reason },
      })
      .returning()

    await this.erasureQueue.add(
      'erasure',
      { tenantId, contactId: dto.contactId, jobRecordId: record!.id },
      { jobId: record!.id, attempts: 3, backoff: { type: 'exponential', delay: 5000 } },
    )

    return { id: record!.id, status: 'queued' }
  }
}
