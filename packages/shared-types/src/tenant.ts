import { z } from 'zod';

export const TenantPlanSchema = z.enum(['free', 'starter', 'pro']);
export type TenantPlan = z.infer<typeof TenantPlanSchema>;

export const TenantStatusSchema = z.enum(['active', 'suspended', 'pending_deletion']);
export type TenantStatus = z.infer<typeof TenantStatusSchema>;

export const TenantSchema = z.object({
  id: z.string().uuid(),
  slug: z.string(),
  name: z.string(),
  plan: TenantPlanSchema,
  status: TenantStatusSchema,
  region: z.string(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type Tenant = z.infer<typeof TenantSchema>;

export const MembershipRoleSchema = z.enum(['owner', 'admin', 'agent']);
export type MembershipRole = z.infer<typeof MembershipRoleSchema>;

export const MembershipSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().uuid(),
  userId: z.string().uuid(),
  role: MembershipRoleSchema,
  status: z.enum(['active', 'invited', 'disabled']),
  createdAt: z.string().datetime(),
});
export type Membership = z.infer<typeof MembershipSchema>;
