import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  ParseUUIDPipe,
  Query,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TenantGuard } from '../common/guards/tenant.guard';
import { CurrentTenant } from '../common/decorators/current-tenant.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { ChannelsService } from './channels.service';
import { LineTokenService } from './line-token.service';
import {
  ConnectChannelSchema,
  VerifyChannelSchema,
  UpdateChannelSchema,
  ListChannelsQuerySchema,
} from './dto/channel.dto';
import type { SessionUser } from '@oa-chat-center/shared-types';

@Controller('api/v1/channels')
@UseGuards(TenantGuard, RolesGuard)
export class ChannelsController {
  constructor(
    private readonly channels: ChannelsService,
    private readonly lineToken: LineTokenService,
    private readonly config: ConfigService,
  ) {}

  private get apiBase(): string {
    return this.config.get<string>('API_BASE') ?? 'http://localhost:3000';
  }

  @Get()
  async list(
    @CurrentTenant() tenantId: string,
    @Query() rawQuery: Record<string, unknown>,
  ) {
    const query = ListChannelsQuerySchema.parse(rawQuery);
    return this.channels.list(tenantId, this.apiBase, query);
  }

  @Get(':id')
  async findOne(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.channels.findOneResponse(tenantId, id, this.apiBase);
  }

  @Post()
  @Roles('owner', 'admin')
  async connect(
    @CurrentTenant() tenantId: string,
    @Body() body: unknown,
  ) {
    const parsed = ConnectChannelSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.channels.connect(tenantId, parsed.data, this.apiBase);
  }

  @Patch(':id')
  @Roles('owner', 'admin')
  async update(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    const parsed = UpdateChannelSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());
    return this.channels.update(tenantId, id, parsed.data, this.apiBase);
  }

  @Post(':id/verify')
  @Roles('owner', 'admin')
  @HttpCode(HttpStatus.OK)
  async verify(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    const parsed = VerifyChannelSchema.safeParse(body);
    if (!parsed.success) throw new BadRequestException(parsed.error.flatten());

    const channel = await this.channels.findById(tenantId, id);
    const client = this.lineToken.getClientForChannel(channel);

    await client.pushMessage(parsed.data.testUserId, [
      { type: 'text', text: 'LINE OA connection verified successfully.' },
    ]);

    return this.channels.markVerified(id, tenantId, this.apiBase);
  }

  @Post(':id/rotate-token')
  @Roles('owner', 'admin')
  @HttpCode(HttpStatus.OK)
  async rotateToken(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() _user: SessionUser,
  ) {
    const channel = await this.channels.findById(tenantId, id);
    // Evict cached client — next getClientForChannel call will mint a fresh token
    this.lineToken['clientCache'].delete(channel.id);
    return { rotated: true, channelId: id };
  }

  @Delete(':id')
  @Roles('owner', 'admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @CurrentTenant() tenantId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.channels.softDelete(id, tenantId);
  }
}
