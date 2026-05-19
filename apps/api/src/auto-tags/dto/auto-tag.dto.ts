import { z } from 'zod';

export const matchModeEnum = z.enum(['contains', 'equals', 'startsWith', 'regex']);

export const createAutoTagRuleSchema = z.object({
  keyword: z.string().min(1).max(200),
  tag: z.string().min(1).max(64),
  matchMode: matchModeEnum.default('contains'),
  caseSensitive: z.boolean().default(false),
  isActive: z.boolean().default(true),
});
export type CreateAutoTagRuleInput = z.infer<typeof createAutoTagRuleSchema>;

export const updateAutoTagRuleSchema = createAutoTagRuleSchema.partial();
export type UpdateAutoTagRuleInput = z.infer<typeof updateAutoTagRuleSchema>;
