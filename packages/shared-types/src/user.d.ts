import { z } from 'zod';
export declare const UserSchema: z.ZodObject<{
    id: z.ZodString;
    email: z.ZodString;
    displayName: z.ZodString;
    avatarUrl: z.ZodNullable<z.ZodString>;
    totpEnabled: z.ZodBoolean;
    createdAt: z.ZodString;
    updatedAt: z.ZodString;
}, "strip", z.ZodTypeAny, {
    id: string;
    createdAt: string;
    updatedAt: string;
    email: string;
    displayName: string;
    avatarUrl: string | null;
    totpEnabled: boolean;
}, {
    id: string;
    createdAt: string;
    updatedAt: string;
    email: string;
    displayName: string;
    avatarUrl: string | null;
    totpEnabled: boolean;
}>;
export type User = z.infer<typeof UserSchema>;
export declare const SessionUserSchema: z.ZodObject<{
    id: z.ZodString;
    email: z.ZodString;
    displayName: z.ZodString;
    avatarUrl: z.ZodNullable<z.ZodString>;
    totpEnabled: z.ZodBoolean;
    createdAt: z.ZodString;
    updatedAt: z.ZodString;
} & {
    activeTenantId: z.ZodNullable<z.ZodString>;
    role: z.ZodNullable<z.ZodEnum<["owner", "admin", "agent"]>>;
}, "strip", z.ZodTypeAny, {
    id: string;
    createdAt: string;
    updatedAt: string;
    email: string;
    displayName: string;
    avatarUrl: string | null;
    totpEnabled: boolean;
    role: "agent" | "owner" | "admin" | null;
    activeTenantId: string | null;
}, {
    id: string;
    createdAt: string;
    updatedAt: string;
    email: string;
    displayName: string;
    avatarUrl: string | null;
    totpEnabled: boolean;
    role: "agent" | "owner" | "admin" | null;
    activeTenantId: string | null;
}>;
export type SessionUser = z.infer<typeof SessionUserSchema>;
//# sourceMappingURL=user.d.ts.map