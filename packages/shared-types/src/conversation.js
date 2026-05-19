"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ConversationSchema = exports.ConversationStatusSchema = void 0;
const zod_1 = require("zod");
exports.ConversationStatusSchema = zod_1.z.enum(['open', 'snoozed', 'resolved']);
exports.ConversationSchema = zod_1.z.object({
    id: zod_1.z.string().uuid(),
    tenantId: zod_1.z.string().uuid(),
    channelId: zod_1.z.string().uuid(),
    contactId: zod_1.z.string().uuid(),
    status: exports.ConversationStatusSchema,
    assigneeId: zod_1.z.string().uuid().nullable(),
    priority: zod_1.z.number().int(),
    nextSeq: zod_1.z.number().int(),
    openedAt: zod_1.z.string().datetime(),
    firstResponseAt: zod_1.z.string().datetime().nullable(),
    lastMessageAt: zod_1.z.string().datetime(),
    resolvedAt: zod_1.z.string().datetime().nullable(),
    snoozedUntil: zod_1.z.string().datetime().nullable(),
    createdAt: zod_1.z.string().datetime(),
    updatedAt: zod_1.z.string().datetime(),
});
//# sourceMappingURL=conversation.js.map