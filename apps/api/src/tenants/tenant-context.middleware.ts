import { Injectable, NestMiddleware } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { Inject } from '@nestjs/common';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { DRIZZLE } from '../infra/database/database.module';
import type * as schema from '../db/schema';
import type { SessionUser } from '@oa-chat-center/shared-types';

type RequestWithSession = {
  session?: { user?: SessionUser };
  dbTenantId?: string;
};

@Injectable()
export class TenantContextMiddleware implements NestMiddleware {
  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  async use(req: RequestWithSession, _res: unknown, next: () => void): Promise<void> {
    const tenantId = req.session?.user?.activeTenantId;
    if (!tenantId) {
      return next();
    }

    // Store tenantId on request so controllers can access it without re-reading session
    req.dbTenantId = tenantId;

    // SET LOCAL only works inside a transaction; the middleware sets a connection-level
    // GUC here (SET, not SET LOCAL) so it persists for the request connection.
    // Individual service methods that need strict RLS use db.transaction() + SET LOCAL.
    await this.db.execute(sql`SET app.current_tenant = ${tenantId}`);

    next();
  }
}
