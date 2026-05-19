import { z } from 'zod';

const messagePayloadSchema = z.object({
  type: z.literal('text'),
  text: z.string().min(1).max(2000),
});

export const recipientFilterSchema = z.object({
  tags: z.array(z.string().min(1).max(64)).default([]),
  tagMode: z.enum(['any', 'all']).default('any'),
  includeBlocked: z.boolean().default(false),
});
export type RecipientFilter = z.infer<typeof recipientFilterSchema>;

export const createBroadcastSchema = z.object({
  name: z.string().min(1).max(200),
  channelId: z.string().uuid(),
  content: z.object({
    messages: z.array(messagePayloadSchema).min(1).max(5),
  }),
  recipientFilter: recipientFilterSchema.default({ tags: [], tagMode: 'any', includeBlocked: false }),
  scheduledAt: z.string().datetime().nullable().optional(),
});
export type CreateBroadcastInput = z.infer<typeof createBroadcastSchema>;

export const previewRecipientsSchema = z.object({
  channelId: z.string().uuid(),
  recipientFilter: recipientFilterSchema,
});
export type PreviewRecipientsInput = z.infer<typeof previewRecipientsSchema>;
