import { z } from 'zod';

export const UserSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  displayName: z.string(),
  avatarUrl: z.string().url().nullable(),
  totpEnabled: z.boolean(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type User = z.infer<typeof UserSchema>;

export const SessionUserSchema = UserSchema.extend({
  activeTenantId: z.string().uuid().nullable(),
  role: z.enum(['owner', 'admin', 'agent']).nullable(),
});
export type SessionUser = z.infer<typeof SessionUserSchema>;
