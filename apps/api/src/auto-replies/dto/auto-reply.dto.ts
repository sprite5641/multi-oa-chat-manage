import { z } from 'zod';

export const triggerEnum = z.enum(['keyword', 'follow', 'any_inbound']);
export const matchModeEnum = z.enum(['contains', 'equals', 'startsWith', 'regex']);

export const createAutoReplyRuleSchema = z.object({
  name: z.string().min(1).max(200),
  trigger: triggerEnum.default('keyword'),
  keyword: z.string().min(1).max(500).optional(),
  matchMode: matchModeEnum.default('contains'),
  caseSensitive: z.boolean().default(false),
  replyBody: z.string().min(1).max(5000),
  cooldownSeconds: z.number().int().min(0).default(0),
  isActive: z.boolean().default(true),
}).refine(
  (d) => d.trigger !== 'keyword' || (d.keyword !== undefined && d.keyword.length > 0),
  { message: 'keyword is required when trigger is "keyword"', path: ['keyword'] },
);

export type CreateAutoReplyRuleInput = z.infer<typeof createAutoReplyRuleSchema>;

export const updateAutoReplyRuleSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  trigger: triggerEnum.optional(),
  keyword: z.string().min(1).max(500).optional(),
  matchMode: matchModeEnum.optional(),
  caseSensitive: z.boolean().optional(),
  replyBody: z.string().min(1).max(5000).optional(),
  cooldownSeconds: z.number().int().min(0).optional(),
  isActive: z.boolean().optional(),
});

export type UpdateAutoReplyRuleInput = z.infer<typeof updateAutoReplyRuleSchema>;
