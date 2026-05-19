import {
  Controller,
  Get,
  Post,
  Patch,
  Query,
  Param,
  Body,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
  Session,
} from '@nestjs/common';
import type { Session as SecureSession } from '@fastify/secure-session';
import { ConversationsService } from './conversations.service';
import {
  listConversationsQuerySchema,
  assignConversationBodySchema,
  snoozeConversationBodySchema,
} from './dto/conversation.dto';

@Controller('conversations')
export class ConversationsController {
  constructor(private readonly conversations: ConversationsService) {}

  @Get()
  list(@Session() session: SecureSession, @Query() rawQuery: Record<string, unknown>) {
    const tenantId = session.get('activeTenantId') as string;
    const query = listConversationsQuerySchema.parse(rawQuery);
    return this.conversations.list(tenantId, query);
  }

  @Get(':id')
  findOne(
    @Session() session: SecureSession,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const tenantId = session.get('activeTenantId') as string;
    return this.conversations.findOne(tenantId, id);
  }

  @Patch(':id/assign')
  assign(
    @Session() session: SecureSession,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    const tenantId = session.get('activeTenantId') as string;
    const { assigneeId } = assignConversationBodySchema.parse(body);
    return this.conversations.assign(tenantId, id, assigneeId);
  }

  @Post(':id/snooze')
  @HttpCode(HttpStatus.OK)
  snooze(
    @Session() session: SecureSession,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    const tenantId = session.get('activeTenantId') as string;
    const { snoozedUntil } = snoozeConversationBodySchema.parse(body);
    return this.conversations.snooze(tenantId, id, new Date(snoozedUntil));
  }

  @Post(':id/resolve')
  @HttpCode(HttpStatus.OK)
  resolve(
    @Session() session: SecureSession,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const tenantId = session.get('activeTenantId') as string;
    return this.conversations.resolve(tenantId, id);
  }

  @Post(':id/reopen')
  @HttpCode(HttpStatus.OK)
  reopen(
    @Session() session: SecureSession,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const tenantId = session.get('activeTenantId') as string;
    return this.conversations.reopen(tenantId, id);
  }
}
