import { Test } from '@nestjs/testing';
import { AuthService } from './auth.service';
import { DRIZZLE } from '../infra/database/database.module';
import { REDIS } from '../infra/redis/redis.module';
import * as argon2 from 'argon2';
import { authenticator } from 'otplib';
import { ConflictException, UnauthorizedException } from '@nestjs/common';

const mockRedis = { set: jest.fn().mockResolvedValue('OK'), getdel: jest.fn() };

const mockUser = {
  id: 'user-uuid-1',
  email: 'test@example.com',
  passwordHash: null as string | null,
  displayName: 'Test User',
  avatarUrl: null,
  totpSecretEnc: null as string | null,
  totpEnabled: false,
  createdAt: new Date(),
  updatedAt: new Date(),
};

function makeDb(overrides: Record<string, unknown> = {}) {
  const select = jest.fn().mockReturnThis();
  const from = jest.fn().mockReturnThis();
  const where = jest.fn().mockReturnThis();
  const limit = jest.fn().mockResolvedValue([]);
  const insert = jest.fn().mockReturnThis();
  const values = jest.fn().mockReturnThis();
  const returning = jest.fn().mockResolvedValue([mockUser]);
  const update = jest.fn().mockReturnThis();
  const set = jest.fn().mockReturnThis();
  const onConflictDoUpdate = jest.fn().mockReturnThis();
  const onConflictDoNothing = jest.fn().mockResolvedValue([]);

  return {
    select,
    from,
    where,
    limit,
    insert,
    values,
    returning,
    update,
    set,
    onConflictDoUpdate,
    onConflictDoNothing,
    ...overrides,
  };
}

describe('AuthService', () => {
  let service: AuthService;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: DRIZZLE, useValue: makeDb() },
        { provide: REDIS, useValue: mockRedis },
      ],
    }).compile();
    service = module.get(AuthService);
  });

  describe('password hashing', () => {
    it('hashes passwords with argon2id', async () => {
      const hash = await argon2.hash('password123', {
        type: argon2.argon2id,
        memoryCost: 65536,
        timeCost: 3,
        parallelism: 1,
      });
      expect(hash).toMatch(/^\$argon2id/);
      const valid = await argon2.verify(hash, 'password123');
      expect(valid).toBe(true);
    });

    it('rejects wrong password', async () => {
      const hash = await argon2.hash('correct-password', {
        type: argon2.argon2id,
        memoryCost: 65536,
        timeCost: 3,
        parallelism: 1,
      });
      const valid = await argon2.verify(hash, 'wrong-password');
      expect(valid).toBe(false);
    });
  });

  describe('TOTP', () => {
    it('generates and verifies TOTP codes', () => {
      const secret = authenticator.generateSecret();
      const token = authenticator.generate(secret);
      const valid = authenticator.verify({ token, secret });
      expect(valid).toBe(true);
    });

    it('rejects invalid TOTP codes', () => {
      const secret = authenticator.generateSecret();
      const valid = authenticator.verify({ token: '000000', secret });
      expect(valid).toBe(false);
    });
  });

  describe('signup', () => {
    it('throws ConflictException when email already exists', async () => {
      const db = makeDb();
      (db.limit as jest.Mock).mockResolvedValueOnce([{ id: 'existing' }]);
      const module = await Test.createTestingModule({
        providers: [
          AuthService,
          { provide: DRIZZLE, useValue: db },
          { provide: REDIS, useValue: mockRedis },
        ],
      }).compile();
      const svc = module.get(AuthService);
      await expect(
        svc.signup({ email: 'test@example.com', password: 'pass1234', displayName: 'Test' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('login', () => {
    it('throws UnauthorizedException for unknown email', async () => {
      const db = makeDb();
      (db.limit as jest.Mock).mockResolvedValueOnce([]);
      const module = await Test.createTestingModule({
        providers: [
          AuthService,
          { provide: DRIZZLE, useValue: db },
          { provide: REDIS, useValue: mockRedis },
        ],
      }).compile();
      const svc = module.get(AuthService);
      await expect(
        svc.login({ email: 'nobody@example.com', password: 'pass1234' }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('throws UnauthorizedException for wrong password', async () => {
      const hash = await argon2.hash('correct', { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 1 });
      const db = makeDb();
      (db.limit as jest.Mock).mockResolvedValueOnce([{ ...mockUser, passwordHash: hash, totpEnabled: false }]);
      const module = await Test.createTestingModule({
        providers: [
          AuthService,
          { provide: DRIZZLE, useValue: db },
          { provide: REDIS, useValue: mockRedis },
        ],
      }).compile();
      const svc = module.get(AuthService);
      await expect(
        svc.login({ email: 'test@example.com', password: 'wrong' }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });
});
