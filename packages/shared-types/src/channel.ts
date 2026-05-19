import { z } from 'zod';

export const ChannelStatusSchema = z.enum(['pending', 'active', 'suspended']);
export type ChannelStatus = z.infer<typeof ChannelStatusSchema>;

export const ChannelSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().uuid(),
  type: z.literal('line'),
  lineChannelId: z.string(),
  displayName: z.string().nullable(),
  pictureUrl: z.string().url().nullable(),
  status: ChannelStatusSchema,
  webhookVerifiedAt: z.string().datetime().nullable(),
  pushQuotaPeriodStart: z.string().nullable(),
  pushCountInPeriod: z.number().int(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type Channel = z.infer<typeof ChannelSchema>;
