import { Test } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { ConversationsService } from './conversations.service';
import { DRIZZLE } from '../infra/database/database.module';

const mockConv = {
  id: 'conv-uuid-1',
  tenantId: 'tenant-uuid-1',
  channelId: 'ch-uuid-1',
  contactId: 'contact-uuid-1',
  status: 'open',
  assigneeId: null,
  priority: 0,
  nextSeq: 0,
  openedAt: new Date(),
  firstResponseAt: null,
  lastMessageAt: new Date(),
  resolvedAt: null,
  snoozedUntil: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

function makeDb(findResult: unknown[] = [mockConv]) {
  const returning = jest.fn().mockResolvedValue([mockConv]);
  const limit = jest.fn().mockResolvedValue(findResult);
  const orderBy = jest.fn().mockReturnThis();
  const where = jest.fn().mockReturnValue({ limit, orderBy, returning });
  const set = jest.fn().mockReturnValue({ where: jest.fn().mockReturnValue({ returning }) });
  const from = jest.fn().mockReturnValue({ where });
  return {
    select: jest.fn().mockReturnValue({ from }),
    update: jest.fn().mockReturnValue({ set }),
    insert: jest.fn().mockReturnThis(),
    values: jest.fn().mockReturnThis(),
  };
}

describe('ConversationsService', () => {
  let service: ConversationsService;

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [
        ConversationsService,
        { provide: DRIZZLE, useValue: makeDb() },
      ],
    }).compile();
    service = module.get(ConversationsService);
  });

  it('is defined', () => {
    expect(service).toBeDefined();
  });

  it('findOne returns conversation when found', async () => {
    const db = makeDb([mockConv]);
    const module = await Test.createTestingModule({
      providers: [
        ConversationsService,
        { provide: DRIZZLE, useValue: db },
      ],
    }).compile();
    const svc = module.get(ConversationsService);
    const result = await svc.findOne('tenant-uuid-1', 'conv-uuid-1');
    expect(result.id).toBe('conv-uuid-1');
  });

  it('findOne throws NotFoundException when not found', async () => {
    const db = makeDb([]);
    const module = await Test.createTestingModule({
      providers: [
        ConversationsService,
        { provide: DRIZZLE, useValue: db },
      ],
    }).compile();
    const svc = module.get(ConversationsService);
    await expect(svc.findOne('tenant-uuid-1', 'missing-id')).rejects.toBeInstanceOf(NotFoundException);
  });
});
