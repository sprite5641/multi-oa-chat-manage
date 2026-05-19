import { z } from 'zod';

export const LoginDto = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  totpCode: z.string().length(6).optional(),
});
export type LoginDto = z.infer<typeof LoginDto>;

export const SignupDto = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  displayName: z.string().min(1).max(100),
});
export type SignupDto = z.infer<typeof SignupDto>;

export const TotpVerifyDto = z.object({
  code: z.string().length(6),
});
export type TotpVerifyDto = z.infer<typeof TotpVerifyDto>;

export const PasswordResetRequestDto = z.object({
  email: z.string().email(),
});
export type PasswordResetRequestDto = z.infer<typeof PasswordResetRequestDto>;

export const PasswordResetConfirmDto = z.object({
  token: z.string().min(32),
  newPassword: z.string().min(8),
});
export type PasswordResetConfirmDto = z.infer<typeof PasswordResetConfirmDto>;

export const InvitationAcceptDto = z.object({
  token: z.string().min(32),
  password: z.string().min(8),
  displayName: z.string().min(1).max(100),
});
export type InvitationAcceptDto = z.infer<typeof InvitationAcceptDto>;
