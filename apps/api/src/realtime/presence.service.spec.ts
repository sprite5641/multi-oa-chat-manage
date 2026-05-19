import { Test, TestingModule } from '@nestjs/testing';
import { PresenceService } from './presence.service';
import { REDIS } from '../infra/redis/redis.module';
import { ScheduleModule } from '@nestjs/schedule';

function makeMockRedis() {
  const store: Record<string, { value: string; expiresAt?: number }> = {};
  const sets: Record<string, Set<string>> = {};
  const published: Array<{ channel: string; message: string }> = [];

  return {
    _store: store,
    _sets: sets,
    _published: published,
    set: jest.fn(async (key: string, value: string, ...args: unknown[]) => {
      const exArg = args.indexOf('EX');
      const ttl = exArg >= 0 ? (args[exArg + 1] as number) : undefined;
      const nxArg = args.indexOf('NX');
      if (nxArg >= 0 && store[key]) return null;
      const entry: { value: string; expiresAt?: number } = { value };
      if (ttl) entry.expiresAt = Date.now() + ttl * 1000;
      store[key] = entry;
      return 'OK';
    }),
    get: jest.fn(async (key: string) => store[key]?.value ?? null),
    del: jest.fn(async (key: string) => { delete store[key]; return 1; }),
    exists: jest.fn(async (key: string) => (store[key] ? 1 : 0)),
    expire: jest.fn(async (key: string, ttl: number) => {
      if (store[key]) store[key].expiresAt = Date.now() + ttl * 1000;
      return 1;
    }),
    sadd: jest.fn(async (key: string, ...members: string[]) => {
      if (!sets[key]) sets[key] = new Set();
      members.forEach((m) => sets[key]!.add(m));
      return members.length;
    }),
    srem: jest.fn(async (key: string, ...members: string[]) => {
      if (!sets[key]) return 0;
      members.forEach((m) => sets[key]!.delete(m));
      return members.length;
    }),
    smembers: jest.fn(async (key: string) => [...(sets[key] ?? new Set())]),
    scan: jest.fn(async (_cursor: string, _match: string, _pattern: string, _count: string, _n: number) => {
      const tenantSets = Object.keys(sets).filter((k) => k.match(/^tenant:.+:online_agents$/));
      return ['0', tenantSets];
    }),
    publish: jest.fn(async (channel: string, message: string) => {
      published.push({ channel, message });
      return 1;
    }),
  };
}

describe('PresenceService', () => {
  let service: PresenceService;
  let redis: ReturnType<typeof makeMockRedis>;

  beforeEach(async () => {
    redis = makeMockRedis();

    const module: TestingModule = await Test.createTestingModule({
      imports: [ScheduleModule.forRoot()],
      providers: [
        PresenceService,
        { provide: REDIS, useValue: redis },
      ],
    }).compile();

    service = module.get<PresenceService>(PresenceService);
  });

  it('handleConnect sets online key and adds to tenant set', async () => {
    await service.handleConnect('user-1', 'tenant-1');
    expect(redis.set).toHaveBeenCalledWith('agent:user-1:online', '1', 'EX', 30);
    expect(redis.sadd).toHaveBeenCalledWith('tenant:tenant-1:online_agents', 'user-1');
  });

  it('handleConnect publishes presence event', async () => {
    await service.handleConnect('user-1', 'tenant-1');
    const published = redis._published.find((p) => p.channel === 'presence:tenant:tenant-1');
    expect(published).toBeDefined();
    const payload = JSON.parse(published!.message) as { type: string; onlineAgents: string[] };
    expect(payload.type).toBe('presence');
    expect(payload.onlineAgents).toContain('user-1');
  });

  it('handleDisconnect deletes online key and publishes', async () => {
    await service.handleConnect('user-1', 'tenant-1');
    redis._published.length = 0;

    await service.handleDisconnect('user-1', 'tenant-1');
    expect(redis.del).toHaveBeenCalledWith('agent:user-1:online');
    expect(redis._published.length).toBeGreaterThan(0);
  });

  it('handleHeartbeat refreshes TTL when key exists', async () => {
    await service.handleConnect('user-1', 'tenant-1');
    await service.handleHeartbeat('user-1', 'tenant-1');
    expect(redis.expire).toHaveBeenCalledWith('agent:user-1:online', 30);
  });

  it('handleHeartbeat re-registers when key expired', async () => {
    // Key not set — simulates expired session
    await service.handleHeartbeat('user-2', 'tenant-1');
    expect(redis.set).toHaveBeenCalledWith('agent:user-2:online', '1', 'EX', 30);
    expect(redis.sadd).toHaveBeenCalledWith('tenant:tenant-1:online_agents', 'user-2');
  });

  it('sweepStaleSessions removes expired members and publishes', async () => {
    // Add user to set but NOT to store (simulates expired key)
    redis._sets['tenant:tenant-1:online_agents'] = new Set(['stale-user', 'live-user']);
    redis._store['agent:live-user:online'] = { value: '1' };
    // stale-user has no entry in store

    await service.sweepStaleSessions();

    expect(redis.srem).toHaveBeenCalledWith('tenant:tenant-1:online_agents', 'stale-user');
    const published = redis._published.find((p) => p.channel === 'presence:tenant:tenant-1');
    expect(published).toBeDefined();
  });

  it('getOnlineAgents returns set members', async () => {
    await service.handleConnect('user-1', 'tenant-2');
    await service.handleConnect('user-2', 'tenant-2');
    const agents = await service.getOnlineAgents('tenant-2');
    expect(agents).toContain('user-1');
    expect(agents).toContain('user-2');
  });
});
