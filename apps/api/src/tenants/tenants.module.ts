import { Module, MiddlewareConsumer, RequestMethod } from '@nestjs/common';
import { TenantsController } from './tenants.controller';
import { TenantsService } from './tenants.service';
import { TenantContextMiddleware } from './tenant-context.middleware';

@Module({
  controllers: [TenantsController],
  providers: [TenantsService, TenantContextMiddleware],
  exports: [TenantsService, TenantContextMiddleware],
})
export class TenantsModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(TenantContextMiddleware)
      .exclude(
        { path: 'webhooks/(.*)', method: RequestMethod.ALL },
        { path: 'healthz', method: RequestMethod.ALL },
        { path: 'readyz', method: RequestMethod.ALL },
        { path: 'metrics', method: RequestMethod.ALL },
        { path: 'api/v1/auth/(.*)', method: RequestMethod.ALL },
      )
      .forRoutes('*');
  }
}
