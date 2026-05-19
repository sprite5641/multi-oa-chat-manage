"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SessionUserSchema = exports.UserSchema = void 0;
const zod_1 = require("zod");
exports.UserSchema = zod_1.z.object({
    id: zod_1.z.string().uuid(),
    email: zod_1.z.string().email(),
    displayName: zod_1.z.string(),
    avatarUrl: zod_1.z.string().url().nullable(),
    totpEnabled: zod_1.z.boolean(),
    createdAt: zod_1.z.string().datetime(),
    updatedAt: zod_1.z.string().datetime(),
});
exports.SessionUserSchema = exports.UserSchema.extend({
    activeTenantId: zod_1.z.string().uuid().nullable(),
    role: zod_1.z.enum(['owner', 'admin', 'agent']).nullable(),
});
//# sourceMappingURL=user.js.map