"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MembershipSchema = exports.MembershipRoleSchema = exports.TenantSchema = exports.TenantStatusSchema = exports.TenantPlanSchema = void 0;
const zod_1 = require("zod");
exports.TenantPlanSchema = zod_1.z.enum(['free', 'starter', 'pro']);
exports.TenantStatusSchema = zod_1.z.enum(['active', 'suspended', 'pending_deletion']);
exports.TenantSchema = zod_1.z.object({
    id: zod_1.z.string().uuid(),
    slug: zod_1.z.string(),
    name: zod_1.z.string(),
    plan: exports.TenantPlanSchema,
    status: exports.TenantStatusSchema,
    region: zod_1.z.string(),
    createdAt: zod_1.z.string().datetime(),
    updatedAt: zod_1.z.string().datetime(),
});
exports.MembershipRoleSchema = zod_1.z.enum(['owner', 'admin', 'agent']);
exports.MembershipSchema = zod_1.z.object({
    id: zod_1.z.string().uuid(),
    tenantId: zod_1.z.string().uuid(),
    userId: zod_1.z.string().uuid(),
    role: exports.MembershipRoleSchema,
    status: zod_1.z.enum(['active', 'invited', 'disabled']),
    createdAt: zod_1.z.string().datetime(),
});
//# sourceMappingURL=tenant.js.map