import { CanActivate, ExecutionContext, Injectable, ForbiddenException } from '@nestjs/common';
import type { SessionUser } from '@oa-chat-center/shared-types';

@Injectable()
export class TenantGuard implements CanActivate {
  canActivate(ctx: ExecutionContext): boolean {
    const request = ctx.switchToHttp().getRequest<{ session?: { user?: SessionUser } }>();
    const user = request.session?.user;
    if (!user?.activeTenantId) {
      throw new ForbiddenException('No active tenant in session');
    }
    return true;
  }
}
