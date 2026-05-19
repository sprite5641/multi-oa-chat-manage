import { Test, TestingModule } from '@nestjs/testing';
import { TypingService } from './typing.service';
import { REDIS } from '../infra/redis/redis.module';

function makeMockRedis() {
  const store: Record<string, { value: string; expiresAt?: number }> = {};
  const published: Array<{ channel: string; message: string }> = [];

  return {
    _store: store,
    _published: published,
    set: jest.fn(async (key: string, value: string, ...args: unknown[]) => {
      const exArg = args.indexOf('EX');
      const ttl = exArg >= 0 ? (args[exArg + 1] as number) : undefined;
      const nxArg = args.indexOf('NX');
      if (nxArg >= 0 && store[key]) return null; // NX: only set if not exists
      const entry: { value: string; expiresAt?: number } = { value };
      if (ttl) entry.expiresAt = Date.now() + ttl * 1000;
      store[key] = entry;
      return 'OK';
    }),
    publish: jest.fn(async (channel: string, message: string) => {
      published.push({ channel, message });
      return 1;
    }),
  };
}

describe('TypingService', () => {
  let service: TypingService;
  let redis: ReturnType<typeof makeMockRedis>;

  beforeEach(async () => {
    redis = makeMockRedis();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TypingService,
        { provide: REDIS, useValue: redis },
      ],
    }).compile();

    service = module.get<TypingService>(TypingService);
  });

  it('publishes typing:true event on first call', async () => {
    const sent = await service.setTyping('user-1', 'conv-1', true);
    expect(sent).toBe(true);
    expect(redis._published.length).toBe(1);
    const payload = JSON.parse(redis._published[0]!.message) as {
      userId: string;
      conversationId: string;
      isTyping: boolean;
      expiresAt: number;
    };
    expect(payload.userId).toBe('user-1');
    expect(payload.conversationId).toBe('conv-1');
    expect(payload.isTyping).toBe(true);
    expect(payload.expiresAt).toBeGreaterThan(Date.now());
  });

  it('publishes to correct channel', async () => {
    await service.setTyping('user-1', 'conv-abc', true);
    expect(redis._published[0]?.channel).toBe('typing:conv:conv-abc');
  });

  it('suppresses second call within 2s (rate limit)', async () => {
    const first = await service.setTyping('user-1', 'conv-1', true);
    expect(first).toBe(true);

    // Rate limit key now set — second call should be suppressed
    const second = await service.setTyping('user-1', 'conv-1', true);
    expect(second).toBe(false);
    expect(redis._published.length).toBe(1); // Only one published
  });

  it('allows different users on same conversation independently', async () => {
    const u1 = await service.setTyping('user-1', 'conv-1', true);
    const u2 = await service.setTyping('user-2', 'conv-1', true);
    expect(u1).toBe(true);
    expect(u2).toBe(true);
    expect(redis._published.length).toBe(2);
  });

  it('allows same user on different conversations independently', async () => {
    const c1 = await service.setTyping('user-1', 'conv-1', true);
    const c2 = await service.setTyping('user-1', 'conv-2', true);
    expect(c1).toBe(true);
    expect(c2).toBe(true);
    expect(redis._published.length).toBe(2);
  });

  it('publishes typing:false event', async () => {
    await service.setTyping('user-1', 'conv-1', false);
    const payload = JSON.parse(redis._published[0]!.message) as { isTyping: boolean };
    expect(payload.isTyping).toBe(false);
  });

  it('expiresAt is approximately 5s in future', async () => {
    const before = Date.now();
    await service.setTyping('user-1', 'conv-1', true);
    const payload = JSON.parse(redis._published[0]!.message) as { expiresAt: number };
    expect(payload.expiresAt).toBeGreaterThanOrEqual(before + 4900);
    expect(payload.expiresAt).toBeLessThanOrEqual(before + 5100);
  });
});
