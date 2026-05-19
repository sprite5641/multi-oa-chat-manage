import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { TenantGuard } from '../common/guards/tenant.guard';
import { CurrentTenant } from '../common/decorators/current-tenant.decorator';
import { ReportsService } from './reports.service';

@Controller('api/v1/reports')
@UseGuards(TenantGuard)
export class ReportsController {
  constructor(private readonly service: ReportsService) {}

  @Get('overview')
  overview(
    @CurrentTenant() tenantId: string,
    @Query('days') daysRaw?: string,
  ) {
    const days = daysRaw ? parseInt(daysRaw, 10) : 7;
    return this.service.overview(tenantId, Number.isFinite(days) ? days : 7);
  }

  @Get('dashboard')
  dashboard(
    @CurrentTenant() tenantId: string,
    @Query('days') daysRaw?: string,
  ) {
    const days = daysRaw ? parseInt(daysRaw, 10) : 7;
    return this.service.dashboard(tenantId, Number.isFinite(days) ? days : 7);
  }
}
