import { z } from 'zod';

export const segmentRuleFieldEnum = z.enum([
  'displayName',
  'lineUserId',
  'language',
  'tags',
  'isBlocked',
  'createdAt',
]);

export const segmentRuleOpEnum = z.enum([
  'equals',
  'not_equals',
  'contains',
  'not_contains',
  'starts_with',
  'ends_with',
  'is_true',
  'is_false',
  'before',
  'after',
  'has_tag',
  'not_has_tag',
]);

export const segmentRuleSchema = z.object({
  field: segmentRuleFieldEnum,
  op: segmentRuleOpEnum,
  value: z.string().max(500).default(''),
});

export type SegmentRule = z.infer<typeof segmentRuleSchema>;

export const segmentDefinitionSchema = z.object({
  logic: z.enum(['and', 'or']).default('and'),
  rules: z.array(segmentRuleSchema).min(0).max(50),
});

export type SegmentDefinition = z.infer<typeof segmentDefinitionSchema>;

export const createSegmentSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(1000).optional(),
  definition: segmentDefinitionSchema,
  isActive: z.boolean().default(true),
});

export type CreateSegmentInput = z.infer<typeof createSegmentSchema>;

export const updateSegmentSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  description: z.string().max(1000).optional(),
  definition: segmentDefinitionSchema.optional(),
  isActive: z.boolean().optional(),
});

export type UpdateSegmentInput = z.infer<typeof updateSegmentSchema>;
