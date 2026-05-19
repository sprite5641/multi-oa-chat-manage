import { z } from 'zod';
export declare const ChannelStatusSchema: z.ZodEnum<["pending", "active", "suspended"]>;
export type ChannelStatus = z.infer<typeof ChannelStatusSchema>;
export declare const ChannelSchema: z.ZodObject<{
    id: z.ZodString;
    tenantId: z.ZodString;
    type: z.ZodLiteral<"line">;
    lineChannelId: z.ZodString;
    displayName: z.ZodNullable<z.ZodString>;
    pictureUrl: z.ZodNullable<z.ZodString>;
    status: z.ZodEnum<["pending", "active", "suspended"]>;
    webhookVerifiedAt: z.ZodNullable<z.ZodString>;
    pushQuotaPeriodStart: z.ZodNullable<z.ZodString>;
    pushCountInPeriod: z.ZodNumber;
    createdAt: z.ZodString;
    updatedAt: z.ZodString;
}, "strip", z.ZodTypeAny, {
    type: "line";
    status: "active" | "pending" | "suspended";
    id: string;
    createdAt: string;
    updatedAt: string;
    displayName: string | null;
    tenantId: string;
    lineChannelId: string;
    pictureUrl: string | null;
    webhookVerifiedAt: string | null;
    pushQuotaPeriodStart: string | null;
    pushCountInPeriod: number;
}, {
    type: "line";
    status: "active" | "pending" | "suspended";
    id: string;
    createdAt: string;
    updatedAt: string;
    displayName: string | null;
    tenantId: string;
    lineChannelId: string;
    pictureUrl: string | null;
    webhookVerifiedAt: string | null;
    pushQuotaPeriodStart: string | null;
    pushCountInPeriod: number;
}>;
export type Channel = z.infer<typeof ChannelSchema>;
//# sourceMappingURL=channel.d.ts.map