import { z } from 'zod';

export const ConversationStatusSchema = z.enum(['open', 'snoozed', 'resolved']);
export type ConversationStatus = z.infer<typeof ConversationStatusSchema>;

export const ConversationSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().uuid(),
  channelId: z.string().uuid(),
  contactId: z.string().uuid(),
  status: ConversationStatusSchema,
  assigneeId: z.string().uuid().nullable(),
  priority: z.number().int(),
  nextSeq: z.number().int(),
  openedAt: z.string().datetime(),
  firstResponseAt: z.string().datetime().nullable(),
  lastMessageAt: z.string().datetime(),
  resolvedAt: z.string().datetime().nullable(),
  snoozedUntil: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type Conversation = z.infer<typeof ConversationSchema>;
