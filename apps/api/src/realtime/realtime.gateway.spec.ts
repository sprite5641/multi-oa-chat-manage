import { Test } from '@nestjs/testing';
import { RealtimeGateway, AuthenticatedSocket } from './realtime.gateway';
import { REDIS } from '../infra/redis/redis.module';
import { DRIZZLE } from '../infra/database/database.module';
import { PresenceService } from './presence.service';
import { TypingService } from './typing.service';

const mockDb = {
  select: jest.fn().mockReturnThis(),
  from: jest.fn().mockReturnThis(),
  where: jest.fn().mockReturnThis(),
  limit: jest.fn().mockResolvedValue([]),
  orderBy: jest.fn().mockReturnThis(),
};

const mockSubscriber = {
  psubscribe: jest.fn((...args: unknown[]) => {
    const cb = args[args.length - 1];
    if (typeof cb === 'function') cb(null);
  }),
  on: jest.fn(),
};

const mockRedis = {
  duplicate: jest.fn().mockReturnValue(mockSubscriber),
  getdel: jest.fn(),
  publish: jest.fn(),
};

const mockPresence = {
  handleConnect: jest.fn().mockResolvedValue(undefined),
  handleDisconnect: jest.fn().mockResolvedValue(undefined),
  handleHeartbeat: jest.fn().mockResolvedValue(undefined),
};

const mockTyping = {
  setTyping: jest.fn().mockResolvedValue(true),
};

function makeClient(overrides: Record<string, unknown> = {}): AuthenticatedSocket {
  return {
    id: 'socket-1',
    handshake: { auth: {}, headers: {} },
    join: jest.fn().mockResolvedValue(undefined),
    leave: jest.fn().mockResolvedValue(undefined),
    emit: jest.fn(),
    disconnect: jest.fn(),
    ...overrides,
  } as unknown as AuthenticatedSocket;
}

describe('RealtimeGateway', () => {
  let gateway: RealtimeGateway;

  beforeEach(async () => {
    jest.clearAllMocks();
    mockRedis.duplicate.mockReturnValue(mockSubscriber);

    const module = await Test.createTestingModule({
      providers: [
        RealtimeGateway,
        { provide: REDIS, useValue: mockRedis },
        { provide: DRIZZLE, useValue: mockDb },
        { provide: PresenceService, useValue: mockPresence },
        { provide: TypingService, useValue: mockTyping },
      ],
    }).compile();

    gateway = module.get(RealtimeGateway);
    gateway.afterInit();
  });

  it('is defined', () => {
    expect(gateway).toBeDefined();
  });

  it('afterInit creates a duplicate subscriber and psubscribes to conv:*, presence:tenant:*, typing:conv:*', () => {
    expect(mockRedis.duplicate).toHaveBeenCalled();
    expect(mockSubscriber.psubscribe).toHaveBeenCalledWith(
      'conv:*',
      'presence:tenant:*',
      'typing:conv:*',
      expect.any(Function),
    );
    expect(mockSubscriber.on).toHaveBeenCalledWith('pmessage', expect.any(Function));
  });

  it('handleDisconnect calls presence.handleDisconnect for authenticated clients', () => {
    const client = makeClient({ user: { id: 'u1' }, tenantId: 't1' });
    gateway.handleDisconnect(client);
    expect(mockPresence.handleDisconnect).toHaveBeenCalledWith('u1', 't1');
  });

  it('handleDisconnect is a no-op for unauthenticated clients', () => {
    const client = makeClient();
    expect(() => gateway.handleDisconnect(client)).not.toThrow();
    expect(mockPresence.handleDisconnect).not.toHaveBeenCalled();
  });

  it('handleJoinConversation joins the conv room', async () => {
    const client = makeClient();
    await gateway.handleJoinConversation(client, { conversationId: 'conv-123' });
    expect(client.join).toHaveBeenCalledWith('conv:conv-123');
    expect(client.emit).toHaveBeenCalledWith('joined:conversation', { conversationId: 'conv-123' });
  });

  it('handleLeaveConversation leaves the conv room', async () => {
    const client = makeClient();
    await gateway.handleLeaveConversation(client, { conversationId: 'conv-123' });
    expect(client.leave).toHaveBeenCalledWith('conv:conv-123');
  });

  it('handleJoinConversation is a no-op when conversationId is missing', async () => {
    const client = makeClient();
    await gateway.handleJoinConversation(client, { conversationId: '' });
    expect(client.join).not.toHaveBeenCalled();
  });

  it('handleHeartbeat calls presence.handleHeartbeat', async () => {
    const client = makeClient({ user: { id: 'u1' }, tenantId: 't1' });
    await gateway.handleHeartbeat(client);
    expect(mockPresence.handleHeartbeat).toHaveBeenCalledWith('u1', 't1');
  });

  it('handleHeartbeat is a no-op when client has no user', async () => {
    const client = makeClient();
    await gateway.handleHeartbeat(client);
    expect(mockPresence.handleHeartbeat).not.toHaveBeenCalled();
  });

  it('handleTyping calls typing.setTyping', async () => {
    const client = makeClient({ user: { id: 'u1' }, tenantId: 't1' });
    await gateway.handleTyping(client, { conversationId: 'conv-123', isTyping: true });
    expect(mockTyping.setTyping).toHaveBeenCalledWith('u1', 'conv-123', true);
  });

  it('handleTyping is a no-op when conversationId is missing', async () => {
    const client = makeClient({ user: { id: 'u1' }, tenantId: 't1' });
    await gateway.handleTyping(client, { conversationId: '', isTyping: true });
    expect(mockTyping.setTyping).not.toHaveBeenCalled();
  });

  it('handleConnection disconnects when token is missing', async () => {
    const client = makeClient({ handshake: { auth: {}, headers: {} } });
    await gateway.handleConnection(client);
    expect(client.emit).toHaveBeenCalledWith('exception', { message: 'Unauthorized' });
    expect(client.disconnect).toHaveBeenCalledWith(true);
  });

  it('handleConnection disconnects when token is expired', async () => {
    mockRedis.getdel.mockResolvedValue(null);
    const client = makeClient({ handshake: { auth: { token: 'expired-token' }, headers: {} } });
    await gateway.handleConnection(client);
    expect(client.disconnect).toHaveBeenCalledWith(true);
  });

  it('handleConnection joins tenant room and calls presence.handleConnect on valid token', async () => {
    mockRedis.getdel.mockResolvedValue(
      JSON.stringify({ user: { id: 'u1', email: 'a@b.com' }, tenantId: 't1' }),
    );
    const client = makeClient({ handshake: { auth: { token: 'valid-token' }, headers: {} } });
    await gateway.handleConnection(client);
    expect(client.join).toHaveBeenCalledWith('t:t1');
    expect(mockPresence.handleConnect).toHaveBeenCalledWith('u1', 't1');
    expect(client.emit).toHaveBeenCalledWith('connected', { userId: 'u1' });
    expect(client.disconnect).not.toHaveBeenCalled();
  });
});
