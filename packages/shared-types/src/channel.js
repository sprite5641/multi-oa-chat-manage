"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ChannelSchema = exports.ChannelStatusSchema = void 0;
const zod_1 = require("zod");
exports.ChannelStatusSchema = zod_1.z.enum(['pending', 'active', 'suspended']);
exports.ChannelSchema = zod_1.z.object({
    id: zod_1.z.string().uuid(),
    tenantId: zod_1.z.string().uuid(),
    type: zod_1.z.literal('line'),
    lineChannelId: zod_1.z.string(),
    displayName: zod_1.z.string().nullable(),
    pictureUrl: zod_1.z.string().url().nullable(),
    status: exports.ChannelStatusSchema,
    webhookVerifiedAt: zod_1.z.string().datetime().nullable(),
    pushQuotaPeriodStart: zod_1.z.string().nullable(),
    pushCountInPeriod: zod_1.z.number().int(),
    createdAt: zod_1.z.string().datetime(),
    updatedAt: zod_1.z.string().datetime(),
});
//# sourceMappingURL=channel.js.map