"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MessageSchema = exports.MessageStatusSchema = exports.MessageContentTypeSchema = void 0;
const zod_1 = require("zod");
exports.MessageContentTypeSchema = zod_1.z.enum([
    'text',
    'sticker',
    'image',
    'video',
    'audio',
    'location',
    'file',
    'flex',
]);
exports.MessageStatusSchema = zod_1.z.enum([
    'queued',
    'sending',
    'sent',
    'delivered',
    'read',
    'failed',
]);
exports.MessageSchema = zod_1.z.object({
    id: zod_1.z.string().uuid(),
    tenantId: zod_1.z.string().uuid(),
    conversationId: zod_1.z.string().uuid(),
    seq: zod_1.z.number().int(),
    direction: zod_1.z.enum(['inbound', 'outbound']),
    senderType: zod_1.z.enum(['contact', 'agent', 'bot', 'system']),
    senderId: zod_1.z.string().uuid().nullable(),
    contentType: exports.MessageContentTypeSchema,
    content: zod_1.z.record(zod_1.z.unknown()),
    lineMessageId: zod_1.z.string().nullable(),
    clientMessageId: zod_1.z.string().nullable(),
    status: exports.MessageStatusSchema,
    failureReason: zod_1.z.string().nullable(),
    createdAt: zod_1.z.string().datetime(),
    sentAt: zod_1.z.string().datetime().nullable(),
    deliveredAt: zod_1.z.string().datetime().nullable(),
    readAt: zod_1.z.string().datetime().nullable(),
});
//# sourceMappingURL=message.js.map