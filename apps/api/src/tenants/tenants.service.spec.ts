import { Test } from '@nestjs/testing';
import { TenantsService } from './tenants.service';
import { DRIZZLE } from '../infra/database/database.module';
import { ConflictException, NotFoundException, ForbiddenException } from '@nestjs/common';

const baseTenant = {
  id: 'tenant-uuid-1',
  slug: 'acme',
  name: 'Acme Corp',
  plan: 'free',
  status: 'active',
  region: 'th',
  dataResidency: 'sg',
  kmsDekId: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const baseMembership = {
  id: 'mem-uuid-1',
  tenantId: 'tenant-uuid-1',
  userId: 'user-uuid-1',
  role: 'agent',
  status: 'active',
  createdAt: new Date(),
};

function makeDb(overrides: Record<string, unknown> = {}) {
  const returning = jest.fn().mockResolvedValue([baseTenant]);
  const onConflictDoNothing = jest.fn().mockResolvedValue([]);
  return {
    select: jest.fn().mockReturnThis(),
    from: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    limit: jest.fn().mockResolvedValue([]),
    insert: jest.fn().mockReturnThis(),
    values: jest.fn().mockReturnThis(),
    returning,
    update: jest.fn().mockReturnThis(),
    set: jest.fn().mockReturnThis(),
    onConflictDoNothing,
    ...overrides,
  };
}

describe('TenantsService', () => {
  let service: TenantsService;
  let db: ReturnType<typeof makeDb>;

  beforeEach(async () => {
    db = makeDb();
    const module = await Test.createTestingModule({
      providers: [TenantsService, { provide: DRIZZLE, useValue: db }],
    }).compile();
    service = module.get(TenantsService);
  });

  describe('create', () => {
    it('throws ConflictException when slug taken', async () => {
      (db.limit as jest.Mock).mockResolvedValueOnce([{ id: 'existing' }]);
      await expect(
        service.create({ slug: 'acme', name: 'Acme', plan: 'free', region: 'th' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('creates tenant and returns mapped shape', async () => {
      const tenant = await service.create({ slug: 'acme', name: 'Acme Corp', plan: 'free', region: 'th' });
      expect(tenant.slug).toBe('acme');
      expect(tenant.plan).toBe('free');
      expect(typeof tenant.createdAt).toBe('string');
    });
  });

  describe('findById', () => {
    it('throws NotFoundException for unknown id', async () => {
      (db.limit as jest.Mock).mockResolvedValueOnce([]);
      await expect(service.findById('unknown-id')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('returns tenant for known id', async () => {
      (db.limit as jest.Mock).mockResolvedValueOnce([baseTenant]);
      const tenant = await service.findById('tenant-uuid-1');
      expect(tenant.id).toBe('tenant-uuid-1');
    });
  });

  describe('removeMember', () => {
    it('throws ForbiddenException for agent role', async () => {
      await expect(
        service.removeMember('tenant-uuid-1', 'user-uuid-2', 'agent'),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('invite', () => {
    it('generates a 64-char hex token', async () => {
      const { token } = await service.invite('tenant-uuid-1', { email: 'new@example.com', role: 'agent' });
      expect(token).toHaveLength(64);
      expect(token).toMatch(/^[0-9a-f]+$/);
    });
  });

  describe('listMembers', () => {
    it('returns empty array when no memberships', async () => {
      (db.where as jest.Mock).mockResolvedValueOnce([]);
      const members = await service.listMembers('tenant-uuid-1');
      expect(Array.isArray(members)).toBe(true);
    });

    it('maps membership fields correctly', async () => {
      (db.where as jest.Mock).mockResolvedValueOnce([baseMembership]);
      const members = await service.listMembers('tenant-uuid-1');
      expect(members[0]?.role).toBe('agent');
      expect(members[0]?.status).toBe('active');
    });
  });
});
