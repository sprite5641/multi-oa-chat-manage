import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  ParseUUIDPipe,
  UseGuards,
  BadRequestException,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { TenantGuard } from '../common/guards/tenant.guard';
import { CurrentTenant } from '../common/decorators/current-tenant.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { SessionUser } from '@oa-chat-center/shared-types';
import { QuickRepliesService } from './quick-replies.service';
import {
  createQuickReplySchema,
  updateQuickReplySchema,
  listQuickRepliesQuerySchema,
} from './dto/quick-reply.dto';

@Controller('api/v1/quick-replies')
@UseGuards(TenantGuard)
export class QuickRepliesController {
  constructor(private readonly service: QuickRepliesService) {}

  @Get()
  list(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: SessionUser,
    @Query() rawQuery: Record<string, unknown>,
  ) {
    const query = listQuickRepliesQuerySchema.parse(rawQuery);
    return this.service.list(tenantId, user.id, query);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: SessionUser,
    @Body() body: unknown,
  ) {
    const parsed = createQuickReplySchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.service.create(tenantId, user.id, parsed.data);
  }

  @Patch(':id')
  update(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    const parsed = updateQuickReplySchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.service.update(tenantId, user.id, id, parsed.data);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentTenant() tenantId: string,
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.service.remove(tenantId, user.id, id);
  }
}
