import { z } from 'zod';

export const createNoteSchema = z.object({
  body: z.string().min(1).max(4000),
  remindAt: z.string().datetime().nullable().optional(),
});
export type CreateNoteInput = z.infer<typeof createNoteSchema>;

export const updateNoteSchema = createNoteSchema.partial();
export type UpdateNoteInput = z.infer<typeof updateNoteSchema>;
