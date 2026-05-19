import { z } from 'zod';

export const ConnectChannelSchema = z.object({
  lineChannelId: z.string().min(1),
  channelSecret: z.string().min(1),
  channelAccessToken: z.string().optional(),
  assertionPublicKeyPem: z.string().optional(),
  displayName: z.string().optional(),
});

export const VerifyChannelSchema = z.object({
  testUserId: z.string().min(1),
});

export const UpdateChannelSchema = z
  .object({
    displayName: z.string().min(1).max(120).nullable().optional(),
    pictureUrl: z.string().url().nullable().optional(),
    channelSecret: z.string().min(1).optional(),
    channelAccessToken: z.string().min(1).nullable().optional(),
    assertionPublicKeyPem: z.string().min(1).nullable().optional(),
    status: z.enum(['active', 'suspended']).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'No fields to update' });

export const ListChannelsQuerySchema = z.object({
  status: z.enum(['active', 'pending', 'suspended', 'all']).optional(),
});

export type ConnectChannelDto = z.infer<typeof ConnectChannelSchema>;
export type VerifyChannelDto = z.infer<typeof VerifyChannelSchema>;
export type UpdateChannelDto = z.infer<typeof UpdateChannelSchema>;
export type ListChannelsQuery = z.infer<typeof ListChannelsQuerySchema>;
