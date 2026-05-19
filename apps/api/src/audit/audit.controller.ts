import { Controller, Get, Query, Session, UseGuards } from '@nestjs/common';
import type { Session as SecureSession } from '@fastify/secure-session';
import { AuditService } from './audit.service';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';

@Controller('audit')
@UseGuards(RolesGuard)
@Roles('owner', 'admin')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  list(
    @Session() session: SecureSession,
    @Query('actor') actor?: string,
    @Query('action') action?: string,
    @Query('resource') resource?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limitRaw?: string,
  ) {
    const tenantId = session.get('activeTenantId') as string;
    const limit = limitRaw ? parseInt(limitRaw, 10) : undefined;
    return this.audit.query(tenantId, { actor, action, resource, from, to, cursor, limit });
  }
}
