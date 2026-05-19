import {
  Injectable,
  Inject,
  NotFoundException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { eq, and } from 'drizzle-orm';
import { randomBytes, createHash } from 'crypto';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { DRIZZLE } from '../infra/database/database.module';
import * as schema from '../db/schema';
import type { CreateTenantDto, UpdateTenantDto, InviteMemberDto } from './dto/tenant.dto';
import type { Tenant, Membership } from '@oa-chat-center/shared-types';

@Injectable()
export class TenantsService {
  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  async create(dto: CreateTenantDto): Promise<Tenant> {
    const existing = await this.db
      .select({ id: schema.tenants.id })
      .from(schema.tenants)
      .where(eq(schema.tenants.slug, dto.slug))
      .limit(1);

    if (existing.length > 0) throw new ConflictException('Slug already taken');

    const [tenant] = await this.db
      .insert(schema.tenants)
      .values({
        slug: dto.slug,
        name: dto.name,
        plan: dto.plan,
        region: dto.region,
      })
      .returning();

    if (!tenant) throw new Error('Failed to create tenant');
    return this.toTenant(tenant);
  }

  async findById(id: string): Promise<Tenant> {
    const [tenant] = await this.db
      .select()
      .from(schema.tenants)
      .where(eq(schema.tenants.id, id))
      .limit(1);

    if (!tenant) throw new NotFoundException('Tenant not found');
    return this.toTenant(tenant);
  }

  async update(id: string, dto: UpdateTenantDto): Promise<Tenant> {
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (dto.name !== undefined) patch['name'] = dto.name;
    if (dto.plan !== undefined) patch['plan'] = dto.plan;
    if (dto.status !== undefined) patch['status'] = dto.status;

    const [tenant] = await this.db
      .update(schema.tenants)
      .set(patch)
      .where(eq(schema.tenants.id, id))
      .returning();

    if (!tenant) throw new NotFoundException('Tenant not found');
    return this.toTenant(tenant);
  }

  async listMembers(tenantId: string): Promise<Membership[]> {
    const rows = await this.db
      .select()
      .from(schema.memberships)
      .where(eq(schema.memberships.tenantId, tenantId));

    return rows.map(this.toMembership);
  }

  async invite(tenantId: string, dto: InviteMemberDto): Promise<{ token: string }> {
    const token = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

    await this.db
      .insert(schema.invitations)
      .values({
        tenantId,
        email: dto.email,
        role: dto.role,
        tokenHash,
        expiresAt,
      })
      .onConflictDoNothing();

    return { token };
  }

  async removeMember(tenantId: string, userId: string, requestorRole: string): Promise<void> {
    if (requestorRole !== 'owner' && requestorRole !== 'admin') {
      throw new ForbiddenException('Only owners and admins can remove members');
    }

    await this.db
      .update(schema.memberships)
      .set({ status: 'disabled' })
      .where(
        and(
          eq(schema.memberships.tenantId, tenantId),
          eq(schema.memberships.userId, userId),
        ),
      );
  }

  async updateMemberRole(
    tenantId: string,
    userId: string,
    role: string,
    requestorRole: string,
  ): Promise<Membership> {
    if (requestorRole !== 'owner' && requestorRole !== 'admin') {
      throw new ForbiddenException('Only owners and admins can change roles');
    }

    const [updated] = await this.db
      .update(schema.memberships)
      .set({ role })
      .where(
        and(
          eq(schema.memberships.tenantId, tenantId),
          eq(schema.memberships.userId, userId),
        ),
      )
      .returning();

    if (!updated) throw new NotFoundException('Membership not found');
    return this.toMembership(updated);
  }

  private toTenant(row: typeof schema.tenants.$inferSelect): Tenant {
    return {
      id: row.id,
      slug: row.slug,
      name: row.name,
      plan: row.plan as Tenant['plan'],
      status: row.status as Tenant['status'],
      region: row.region,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private toMembership(row: typeof schema.memberships.$inferSelect): Membership {
    return {
      id: row.id,
      tenantId: row.tenantId,
      userId: row.userId,
      role: row.role as Membership['role'],
      status: row.status as Membership['status'],
      createdAt: row.createdAt.toISOString(),
    };
  }
}
