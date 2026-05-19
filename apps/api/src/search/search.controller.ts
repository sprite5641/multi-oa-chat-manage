import { Controller, Get, Query, Session } from '@nestjs/common';
import type { Session as SecureSession } from '@fastify/secure-session';
import { SearchService } from './search.service';
import { z } from 'zod';

const searchQuerySchema = z.object({
  q: z.string().min(1).max(500),
  conversationId: z.string().uuid().optional(),
  direction: z.enum(['inbound', 'outbound']).optional(),
  contentType: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

@Controller('search')
export class SearchController {
  constructor(private readonly search: SearchService) {}

  @Get('messages')
  async searchMessages(
    @Session() session: SecureSession,
    @Query() rawQuery: Record<string, unknown>,
  ) {
    const tenantId = session.get('activeTenantId') as string;
    const { q, conversationId, direction, contentType, limit, offset } = searchQuerySchema.parse(rawQuery);
    // tenantId is always injected from the authenticated session — never from query params
    return this.search.search(tenantId, {
      q,
      limit,
      offset,
      ...(conversationId !== undefined && { conversationId }),
      ...(direction !== undefined && { direction }),
      ...(contentType !== undefined && { contentType }),
    });
  }
}
