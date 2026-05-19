import { Controller, Get, Query, Session, UseGuards } from '@nestjs/common';
import type { Session as SecureSession } from '@fastify/secure-session';
import { AuditService, type AuditQuery } from './audit.service';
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

    // Build query object without setting optional keys to undefined (exactOptionalPropertyTypes)
    const q: AuditQuery = {};
    if (actor) q.actor = actor;
    if (action) q.action = action;
    if (resource) q.resource = resource;
    if (from) q.from = from;
    if (to) q.to = to;
    if (cursor) q.cursor = cursor;
    if (limit !== undefined) q.limit = limit;

    return this.audit.query(tenantId, q);
  }
}
