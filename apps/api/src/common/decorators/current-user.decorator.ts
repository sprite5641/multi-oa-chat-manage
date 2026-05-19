import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { SessionUser } from '@oa-chat-center/shared-types';

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): SessionUser | undefined => {
    const request = ctx.switchToHttp().getRequest<{ session?: { user?: SessionUser } }>();
    return request.session?.user;
  },
);
