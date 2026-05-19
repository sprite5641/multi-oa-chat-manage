import { z } from 'zod';

export const CreateTenantDto = z.object({
  slug: z.string().min(2).max(50).regex(/^[a-z0-9-]+$/),
  name: z.string().min(1).max(100),
  plan: z.enum(['free', 'starter', 'pro']).default('free'),
  region: z.string().default('th'),
});
export type CreateTenantDto = z.infer<typeof CreateTenantDto>;

export const UpdateTenantDto = z.object({
  name: z.string().min(1).max(100).optional(),
  plan: z.enum(['free', 'starter', 'pro']).optional(),
  status: z.enum(['active', 'suspended']).optional(),
});
export type UpdateTenantDto = z.infer<typeof UpdateTenantDto>;

export const InviteMemberDto = z.object({
  email: z.string().email(),
  role: z.enum(['admin', 'agent']).default('agent'),
});
export type InviteMemberDto = z.infer<typeof InviteMemberDto>;

export const UpdateMemberDto = z.object({
  role: z.enum(['admin', 'agent']),
});
export type UpdateMemberDto = z.infer<typeof UpdateMemberDto>;
