import { z } from 'zod';

const shortcutPattern = /^\/[a-zA-Z0-9_-]{1,32}$/;

export const createQuickReplySchema = z.object({
  shortcut: z.string().regex(shortcutPattern, 'shortcut must look like /word'),
  title: z.string().min(1).max(120),
  body: z.string().min(1).max(2000),
  scope: z.enum(['personal', 'shared']).default('personal'),
  sortOrder: z.number().int().min(0).max(9999).optional(),
});
export type CreateQuickReplyInput = z.infer<typeof createQuickReplySchema>;

export const updateQuickReplySchema = createQuickReplySchema.partial();
export type UpdateQuickReplyInput = z.infer<typeof updateQuickReplySchema>;

export const listQuickRepliesQuerySchema = z.object({
  q: z.string().max(200).optional(),
});
export type ListQuickRepliesQuery = z.infer<typeof listQuickRepliesQuerySchema>;
