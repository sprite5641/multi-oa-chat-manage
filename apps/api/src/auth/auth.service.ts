import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  ConflictException,
  NotFoundException,
  Inject,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { authenticator } from 'otplib';
import { toDataURL } from 'qrcode';
import { randomBytes } from 'crypto';
import { eq, and } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type Redis from 'ioredis';
import { DRIZZLE } from '../infra/database/database.module';
import { REDIS } from '../infra/redis/redis.module';
import * as schema from '../db/schema';
import type { LoginDto, SignupDto, TotpVerifyDto, InvitationAcceptDto } from './dto/login.dto';
import type { SessionUser } from '@oa-chat-center/shared-types';

const ARGON2_OPTIONS: argon2.Options = {
  type: argon2.argon2id,
  memoryCost: 65536,   // 64 MB
  timeCost: 3,
  parallelism: 1,
};

const WS_TOKEN_PREFIX = 'ws:token:';
const WS_TOKEN_TTL = 30;

@Injectable()
export class AuthService {
  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async signup(dto: SignupDto): Promise<SessionUser> {
    const existing = await this.db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(schema.users.email, dto.email))
      .limit(1);

    if (existing.length > 0) {
      throw new ConflictException('Email already registered');
    }

    const passwordHash = await argon2.hash(dto.password, ARGON2_OPTIONS);

    const [user] = await this.db
      .insert(schema.users)
      .values({
        email: dto.email,
        passwordHash,
        displayName: dto.displayName,
      })
      .returning();

    if (!user) throw new BadRequestException('Failed to create user');

    return this.toSessionUser(user, null, null);
  }

  async login(dto: LoginDto): Promise<SessionUser> {
    const [user] = await this.db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, dto.email))
      .limit(1);

    if (!user) throw new UnauthorizedException('Invalid credentials');

    if (!user.passwordHash) {
      throw new UnauthorizedException('Use Google sign-in for this account');
    }

    const valid = await argon2.verify(user.passwordHash, dto.password);
    if (!valid) throw new UnauthorizedException('Invalid credentials');

    if (user.totpEnabled) {
      if (!dto.totpCode) {
        throw new UnauthorizedException('TOTP code required');
      }
      const secret = user.totpSecretEnc;
      if (!secret || !authenticator.verify({ token: dto.totpCode, secret })) {
        throw new UnauthorizedException('Invalid TOTP code');
      }
    }

    const membership = await this.db
      .select({ tenantId: schema.memberships.tenantId, role: schema.memberships.role })
      .from(schema.memberships)
      .where(
        and(
          eq(schema.memberships.userId, user.id),
          eq(schema.memberships.status, 'active'),
        ),
      )
      .limit(1);

    const activeMembership = membership[0];

    return this.toSessionUser(
      user,
      activeMembership?.tenantId ?? null,
      activeMembership?.role ?? null,
    );
  }

  async loginWithGoogle(profile: {
    id: string;
    emails?: Array<{ value: string; [key: string]: unknown }> | undefined;
    displayName?: string | undefined;
    photos?: Array<{ value: string; [key: string]: unknown }> | undefined;
  }): Promise<SessionUser> {
    const email = profile.emails?.[0]?.value;
    if (!email) throw new BadRequestException('No email from Google');

    const [existing] = await this.db
      .select()
      .from(schema.users)
      .where(eq(schema.users.email, email))
      .limit(1);

    let user = existing;

    if (!user) {
      const [created] = await this.db
        .insert(schema.users)
        .values({
          email,
          displayName: profile.displayName ?? email,
          avatarUrl: profile.photos?.[0]?.value ?? null,
        })
        .returning();
      if (!created) throw new BadRequestException('Failed to create user');
      user = created;
    }

    const membership = await this.db
      .select({ tenantId: schema.memberships.tenantId, role: schema.memberships.role })
      .from(schema.memberships)
      .where(
        and(
          eq(schema.memberships.userId, user.id),
          eq(schema.memberships.status, 'active'),
        ),
      )
      .limit(1);

    const activeMembership = membership[0];

    return this.toSessionUser(
      user,
      activeMembership?.tenantId ?? null,
      activeMembership?.role ?? null,
    );
  }

  async setupTotp(userId: string): Promise<{ secret: string; qrCodeUrl: string }> {
    const [user] = await this.db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, userId))
      .limit(1);

    if (!user) throw new NotFoundException('User not found');
    if (user.totpEnabled) throw new BadRequestException('2FA already enabled');

    const secret = authenticator.generateSecret();
    const otpauth = authenticator.keyuri(user.email, 'OA Chat Center', secret);
    const qrCodeUrl = await toDataURL(otpauth);

    // Store secret temporarily (not yet confirmed)
    await this.db
      .update(schema.users)
      .set({ totpSecretEnc: secret })
      .where(eq(schema.users.id, userId));

    return { secret, qrCodeUrl };
  }

  async verifyAndEnableTotp(userId: string, dto: TotpVerifyDto): Promise<void> {
    const [user] = await this.db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, userId))
      .limit(1);

    if (!user?.totpSecretEnc) throw new BadRequestException('No pending TOTP setup');

    const valid = authenticator.verify({ token: dto.code, secret: user.totpSecretEnc });
    if (!valid) throw new UnauthorizedException('Invalid TOTP code');

    await this.db
      .update(schema.users)
      .set({ totpEnabled: true })
      .where(eq(schema.users.id, userId));
  }

  async disableTotp(userId: string, dto: TotpVerifyDto): Promise<void> {
    const [user] = await this.db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, userId))
      .limit(1);

    if (!user?.totpEnabled || !user.totpSecretEnc) {
      throw new BadRequestException('2FA not enabled');
    }

    const valid = authenticator.verify({ token: dto.code, secret: user.totpSecretEnc });
    if (!valid) throw new UnauthorizedException('Invalid TOTP code');

    await this.db
      .update(schema.users)
      .set({ totpEnabled: false, totpSecretEnc: null })
      .where(eq(schema.users.id, userId));
  }

  async acceptInvitation(dto: InvitationAcceptDto): Promise<SessionUser> {
    const tokenHash = await this.hashToken(dto.token);

    const [invitation] = await this.db
      .select()
      .from(schema.invitations)
      .where(eq(schema.invitations.tokenHash, tokenHash))
      .limit(1);

    if (!invitation) throw new NotFoundException('Invalid or expired invitation');
    if (invitation.usedAt) throw new BadRequestException('Invitation already used');
    if (new Date(invitation.expiresAt) < new Date()) {
      throw new BadRequestException('Invitation expired');
    }

    const passwordHash = await argon2.hash(dto.password, ARGON2_OPTIONS);

    const [user] = await this.db
      .insert(schema.users)
      .values({
        email: invitation.email,
        passwordHash,
        displayName: dto.displayName,
      })
      .onConflictDoUpdate({
        target: schema.users.email,
        set: { passwordHash, displayName: dto.displayName },
      })
      .returning();

    if (!user) throw new BadRequestException('Failed to create user');

    await this.db
      .insert(schema.memberships)
      .values({
        tenantId: invitation.tenantId,
        userId: user.id,
        role: invitation.role,
        status: 'active',
      })
      .onConflictDoNothing();

    await this.db
      .update(schema.invitations)
      .set({ usedAt: new Date() })
      .where(eq(schema.invitations.id, invitation.id));

    return this.toSessionUser(user, invitation.tenantId, invitation.role as SessionUser['role']);
  }

  private toSessionUser(
    user: typeof schema.users.$inferSelect,
    activeTenantId: string | null,
    role: string | null,
  ): SessionUser {
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl ?? null,
      totpEnabled: user.totpEnabled,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
      activeTenantId: activeTenantId ?? null,
      role: (role as SessionUser['role']) ?? null,
    };
  }

  async issueWsToken(user: SessionUser, tenantId: string): Promise<{ token: string }> {
    const token = randomBytes(24).toString('hex');
    await this.redis.set(
      `${WS_TOKEN_PREFIX}${token}`,
      JSON.stringify({ user, tenantId }),
      'EX',
      WS_TOKEN_TTL,
    );
    return { token };
  }

  private async hashToken(token: string): Promise<string> {
    const { createHash } = await import('crypto');
    return createHash('sha256').update(token).digest('hex');
  }
}
