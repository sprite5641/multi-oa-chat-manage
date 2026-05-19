import { z } from 'zod';

export const listConversationsQuerySchema = z.object({
  status: z.enum(['open', 'snoozed', 'resolved']).optional(),
  assigneeId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().optional(), // last conversation's lastMessageAt ISO string
});

export type ListConversationsQuery = z.infer<typeof listConversationsQuerySchema>;

export const assignConversationBodySchema = z.object({
  assigneeId: z.string().uuid(),
});

export const snoozeConversationBodySchema = z.object({
  snoozedUntil: z.string().datetime(),
});
