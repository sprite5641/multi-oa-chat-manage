import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { TenantsService } from './tenants.service';
import { CreateTenantDto, UpdateTenantDto, InviteMemberDto, UpdateMemberDto } from './dto/tenant.dto';
import { SessionGuard } from '../common/guards/session.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { TenantGuard } from '../common/guards/tenant.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { CurrentTenant } from '../common/decorators/current-tenant.decorator';
import type { SessionUser, Tenant, Membership } from '@oa-chat-center/shared-types';

@Controller('tenants')
@UseGuards(SessionGuard, TenantGuard, RolesGuard)
export class TenantsController {
  constructor(private readonly tenantsService: TenantsService) {}

  @Post()
  @Roles('owner', 'admin')
  async create(@Body() body: unknown): Promise<Tenant> {
    const dto = CreateTenantDto.parse(body);
    return this.tenantsService.create(dto);
  }

  @Get('current')
  async getCurrent(@CurrentTenant() tenantId: string): Promise<Tenant> {
    return this.tenantsService.findById(tenantId);
  }

  @Patch('current')
  @Roles('owner', 'admin')
  async update(
    @CurrentTenant() tenantId: string,
    @Body() body: unknown,
  ): Promise<Tenant> {
    const dto = UpdateTenantDto.parse(body);
    return this.tenantsService.update(tenantId, dto);
  }

  @Get('current/members')
  async listMembers(@CurrentTenant() tenantId: string): Promise<Membership[]> {
    return this.tenantsService.listMembers(tenantId);
  }

  @Post('current/members/invite')
  @Roles('owner', 'admin')
  async invite(
    @CurrentTenant() tenantId: string,
    @Body() body: unknown,
  ): Promise<{ token: string }> {
    const dto = InviteMemberDto.parse(body);
    return this.tenantsService.invite(tenantId, dto);
  }

  @Patch('current/members/:userId')
  @Roles('owner', 'admin')
  async updateMember(
    @CurrentTenant() tenantId: string,
    @Param('userId') userId: string,
    @Body() body: unknown,
    @CurrentUser() user: SessionUser,
  ): Promise<Membership> {
    const dto = UpdateMemberDto.parse(body);
    return this.tenantsService.updateMemberRole(tenantId, userId, dto.role, user.role ?? '');
  }

  @Delete('current/members/:userId')
  @HttpCode(204)
  @Roles('owner', 'admin')
  async removeMember(
    @CurrentTenant() tenantId: string,
    @Param('userId') userId: string,
    @CurrentUser() user: SessionUser,
  ): Promise<void> {
    return this.tenantsService.removeMember(tenantId, userId, user.role ?? '');
  }
}
