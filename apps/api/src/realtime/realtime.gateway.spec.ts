import { Test } from '@nestjs/testing';
import { RealtimeGateway, AuthenticatedSocket } from './realtime.gateway';
import { REDIS } from '../infra/redis/redis.module';

const mockSubscriber = {
  psubscribe: jest.fn((_pattern: string, cb: (err: null) => void) => cb(null)),
  on: jest.fn(),
};

const mockRedis = {
  duplicate: jest.fn().mockReturnValue(mockSubscriber),
  getdel: jest.fn(),
  publish: jest.fn(),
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
      ],
    }).compile();

    gateway = module.get(RealtimeGateway);
    gateway.afterInit();
  });

  it('is defined', () => {
    expect(gateway).toBeDefined();
  });

  it('afterInit creates a duplicate subscriber and psubscribes to conv:*', () => {
    expect(mockRedis.duplicate).toHaveBeenCalled();
    expect(mockSubscriber.psubscribe).toHaveBeenCalledWith('conv:*', expect.any(Function));
    expect(mockSubscriber.on).toHaveBeenCalledWith('pmessage', expect.any(Function));
  });

  it('handleDisconnect logs without error', () => {
    expect(() => gateway.handleDisconnect(makeClient())).not.toThrow();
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

  it('handleConnection joins tenant room on valid token', async () => {
    mockRedis.getdel.mockResolvedValue(
      JSON.stringify({ user: { id: 'u1', email: 'a@b.com' }, tenantId: 't1' }),
    );
    const client = makeClient({ handshake: { auth: { token: 'valid-token' }, headers: {} } });
    await gateway.handleConnection(client);
    expect(client.join).toHaveBeenCalledWith('t:t1');
    expect(client.emit).toHaveBeenCalledWith('connected', { userId: 'u1' });
    expect(client.disconnect).not.toHaveBeenCalled();
  });
});
