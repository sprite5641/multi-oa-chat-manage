import { z } from 'zod';

export const SendMessageSchema = z.object({
  clientMessageId: z.string().uuid(),
  contentType: z.enum(['text', 'image', 'sticker', 'flex']),
  content: z.record(z.unknown()),
});

export type SendMessageDto = z.infer<typeof SendMessageSchema>;
