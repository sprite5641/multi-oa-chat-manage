import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export const CurrentTenant = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string | undefined => {
    const request = ctx.switchToHttp().getRequest<{ session?: { user?: { activeTenantId?: string } } }>();
    return request.session?.user?.activeTenantId ?? undefined;
  },
);
