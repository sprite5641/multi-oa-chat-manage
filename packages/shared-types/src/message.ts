import { z } from 'zod';

export const MessageContentTypeSchema = z.enum([
  'text',
  'sticker',
  'image',
  'video',
  'audio',
  'location',
  'file',
  'flex',
]);
export type MessageContentType = z.infer<typeof MessageContentTypeSchema>;

export const MessageStatusSchema = z.enum([
  'queued',
  'sending',
  'sent',
  'delivered',
  'read',
  'failed',
]);
export type MessageStatus = z.infer<typeof MessageStatusSchema>;

export const MessageSchema = z.object({
  id: z.string().uuid(),
  tenantId: z.string().uuid(),
  conversationId: z.string().uuid(),
  seq: z.number().int(),
  direction: z.enum(['inbound', 'outbound']),
  senderType: z.enum(['contact', 'agent', 'bot', 'system']),
  senderId: z.string().uuid().nullable(),
  contentType: MessageContentTypeSchema,
  content: z.record(z.unknown()),
  lineMessageId: z.string().nullable(),
  clientMessageId: z.string().nullable(),
  status: MessageStatusSchema,
  failureReason: z.string().nullable(),
  createdAt: z.string().datetime(),
  sentAt: z.string().datetime().nullable(),
  deliveredAt: z.string().datetime().nullable(),
  readAt: z.string().datetime().nullable(),
});
export type Message = z.infer<typeof MessageSchema>;
