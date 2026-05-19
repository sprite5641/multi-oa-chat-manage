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

export type ConnectChannelDto = z.infer<typeof ConnectChannelSchema>;
export type VerifyChannelDto = z.infer<typeof VerifyChannelSchema>;
