import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  MessageBody,
  ConnectedSocket,
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
} from '@nestjs/websockets';
import { Inject, Logger } from '@nestjs/common';
import type { Server, Socket } from 'socket.io';
import type Redis from 'ioredis';
import { REDIS } from '../infra/redis/redis.module';
import type { SessionUser } from '@oa-chat-center/shared-types';

export type AuthenticatedSocket = Socket & {
  user: SessionUser;
  tenantId: string;
};

interface ConvRedisEvent {
  type: 'message:new' | 'message:update' | 'presence:update' | 'typing';
  conversationId?: string;
  messageId?: string;
  status?: string;
  userId?: string;
  isTyping?: boolean;
}

const WS_TOKEN_PREFIX = 'ws:token:';
const WS_TOKEN_TTL = 30; // seconds

@WebSocketGateway({
  cors: { origin: process.env['NUXT_ORIGIN'] ?? 'http://localhost:3001', credentials: true },
  namespace: '/ws',
  transports: ['websocket'],
})
export class RealtimeGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
  @WebSocketServer()
  server!: Server;

  private readonly logger = new Logger(RealtimeGateway.name);
  private subscriber!: Redis;

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  afterInit(): void {
    // Subscriber connection must be dedicated — ioredis blocks on subscribe
    this.subscriber = this.redis.duplicate();

    this.subscriber.psubscribe('conv:*', (err) => {
      if (err) this.logger.error('psubscribe failed', err);
    });

    this.subscriber.on('pmessage', (_pattern: string, channel: string, message: string) => {
      try {
        const payload = JSON.parse(message) as ConvRedisEvent;
        const convId = channel.replace(/^conv:/, '');
        this.server.to(`conv:${convId}`).emit(payload.type, payload);
      } catch (err) {
        this.logger.warn('pmessage parse error', err);
      }
    });

    this.logger.log('RealtimeGateway initialized');
  }

  async handleConnection(client: Socket): Promise<void> {
    try {
      const token = client.handshake.auth['token'] as string | undefined;
      if (!token) {
        client.emit('exception', { message: 'Unauthorized' });
        client.disconnect(true);
        return;
      }

      const raw = await this.redis.getdel(`${WS_TOKEN_PREFIX}${token}`);
      if (!raw) {
        client.emit('exception', { message: 'Token expired or invalid' });
        client.disconnect(true);
        return;
      }

      const { user, tenantId } = JSON.parse(raw) as { user: SessionUser; tenantId: string };
      const authed = client as AuthenticatedSocket;
      authed.user = user;
      authed.tenantId = tenantId;

      // Tenant-scoped broadcast room
      await client.join(`t:${tenantId}`);

      this.logger.debug(`Connected: ${client.id} user=${user.id} tenant=${tenantId}`);
      client.emit('connected', { userId: user.id });
    } catch (err) {
      this.logger.error('handleConnection error', err);
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket): void {
    this.logger.debug(`Disconnected: ${client.id}`);
  }

  @SubscribeMessage('join:conversation')
  async handleJoinConversation(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { conversationId: string },
  ): Promise<void> {
    if (!data?.conversationId) return;
    await client.join(`conv:${data.conversationId}`);
    client.emit('joined:conversation', { conversationId: data.conversationId });
  }

  @SubscribeMessage('leave:conversation')
  async handleLeaveConversation(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { conversationId: string },
  ): Promise<void> {
    if (!data?.conversationId) return;
    await client.leave(`conv:${data.conversationId}`);
  }

  static wsTokenPrefix(): string {
    return WS_TOKEN_PREFIX;
  }

  static wsTokenTtl(): number {
    return WS_TOKEN_TTL;
  }
}
