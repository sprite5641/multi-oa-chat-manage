import { z } from 'zod';
export declare const TenantPlanSchema: z.ZodEnum<["free", "starter", "pro"]>;
export type TenantPlan = z.infer<typeof TenantPlanSchema>;
export declare const TenantStatusSchema: z.ZodEnum<["active", "suspended", "pending_deletion"]>;
export type TenantStatus = z.infer<typeof TenantStatusSchema>;
export declare const TenantSchema: z.ZodObject<{
    id: z.ZodString;
    slug: z.ZodString;
    name: z.ZodString;
    plan: z.ZodEnum<["free", "starter", "pro"]>;
    status: z.ZodEnum<["active", "suspended", "pending_deletion"]>;
    region: z.ZodString;
    createdAt: z.ZodString;
    updatedAt: z.ZodString;
}, "strip", z.ZodTypeAny, {
    status: "active" | "suspended" | "pending_deletion";
    id: string;
    name: string;
    slug: string;
    plan: "free" | "starter" | "pro";
    region: string;
    createdAt: string;
    updatedAt: string;
}, {
    status: "active" | "suspended" | "pending_deletion";
    id: string;
    name: string;
    slug: string;
    plan: "free" | "starter" | "pro";
    region: string;
    createdAt: string;
    updatedAt: string;
}>;
export type Tenant = z.infer<typeof TenantSchema>;
export declare const MembershipRoleSchema: z.ZodEnum<["owner", "admin", "agent"]>;
export type MembershipRole = z.infer<typeof MembershipRoleSchema>;
export declare const MembershipSchema: z.ZodObject<{
    id: z.ZodString;
    tenantId: z.ZodString;
    userId: z.ZodString;
    role: z.ZodEnum<["owner", "admin", "agent"]>;
    status: z.ZodEnum<["active", "invited", "disabled"]>;
    createdAt: z.ZodString;
}, "strip", z.ZodTypeAny, {
    status: "active" | "invited" | "disabled";
    id: string;
    createdAt: string;
    tenantId: string;
    userId: string;
    role: "agent" | "owner" | "admin";
}, {
    status: "active" | "invited" | "disabled";
    id: string;
    createdAt: string;
    tenantId: string;
    userId: string;
    role: "agent" | "owner" | "admin";
}>;
export type Membership = z.infer<typeof MembershipSchema>;
//# sourceMappingURL=tenant.d.ts.map