import { Controller, Get, Param, ParseUUIDPipe, Query, Session, NotFoundException } from '@nestjs/common';
import type { Session as SecureSession } from '@fastify/secure-session';
import { ContactsService } from './contacts.service';
import { listContactsQuerySchema } from './dto/contact.dto';

@Controller('contacts')
export class ContactsController {
  constructor(private readonly contacts: ContactsService) {}

  @Get()
  list(@Session() session: SecureSession, @Query() rawQuery: Record<string, unknown>) {
    const tenantId = session.get('activeTenantId') as string;
    if (!tenantId) throw new NotFoundException('No active tenant');
    const query = listContactsQuerySchema.parse(rawQuery);
    return this.contacts.list(tenantId, query);
  }

  @Get(':id')
  findOne(
    @Session() session: SecureSession,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const tenantId = session.get('activeTenantId') as string;
    if (!tenantId) throw new NotFoundException('No active tenant');
    return this.contacts.findOne(tenantId, id);
  }
}
