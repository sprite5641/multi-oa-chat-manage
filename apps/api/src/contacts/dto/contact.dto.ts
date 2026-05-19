import { z } from 'zod';

export const listContactsQuerySchema = z.object({
  channelId: z.string().uuid().optional(),
  q: z.string().max(200).optional(),
  isBlocked: z
    .union([z.literal('true'), z.literal('false'), z.boolean()])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === true || v === 'true')),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().optional(),
});

export type ListContactsQuery = z.infer<typeof listContactsQuerySchema>;
