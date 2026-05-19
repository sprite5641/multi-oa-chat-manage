import {
  Controller,
  Get,
  Param,
  UseGuards,
  NotFoundException,
} from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { eq, and } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { DRIZZLE } from '../infra/database/database.module';
import { TenantGuard } from '../common/guards/tenant.guard';
import { CurrentTenant } from '../common/decorators/current-tenant.decorator';
import { R2Service } from '../infra/r2/r2.service';
import * as schema from '../db/schema';

const SIGNED_URL_TTL_SECONDS = 3600;

@Controller('api/v1/attachments')
@UseGuards(TenantGuard)
export class AttachmentsController {
  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly r2: R2Service,
  ) {}

  @Get(':id/signed-url')
  async signedUrl(
    @Param('id') id: string,
    @CurrentTenant() tenantId: string,
  ) {
    const [attachment] = await this.db
      .select()
      .from(schema.messageAttachments)
      .where(and(
        eq(schema.messageAttachments.id, id),
        eq(schema.messageAttachments.tenantId, tenantId),
      ))
      .limit(1);

    if (!attachment) throw new NotFoundException('Attachment not found');

    const url = await this.r2.presignedGet(attachment.r2Key, SIGNED_URL_TTL_SECONDS);
    return {
      id: attachment.id,
      url,
      expiresInSeconds: SIGNED_URL_TTL_SECONDS,
      mimeType: attachment.mimeType,
      kind: attachment.kind,
    };
  }
}
