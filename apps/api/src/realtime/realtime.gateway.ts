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
import { gt, eq, and, asc } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { REDIS } from '../infra/redis/redis.module';
import { DRIZZLE } from '../infra/database/database.module';
import { PresenceService } from './presence.service';
import { TypingService } from './typing.service';
import * as schema from '../db/schema';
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

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly presence: PresenceService,
    private readonly typing: TypingService,
  ) {}

  afterInit(): void {
    // Subscriber connection must be dedicated — ioredis blocks on subscribe
    this.subscriber = this.redis.duplicate();

    // Subscribe to message events (conv:<id>), presence (presence:tenant:<tid>), typing (typing:conv:<id>)
    this.subscriber.psubscribe('conv:*', 'presence:tenant:*', 'typing:conv:*', (err) => {
      if (err) this.logger.error('psubscribe failed', err);
    });

    this.subscriber.on('pmessage', (_pattern: string, channel: string, message: string) => {
      try {
        const payload = JSON.parse(message) as ConvRedisEvent;

        if (channel.startsWith('conv:')) {
          const convId = channel.replace(/^conv:/, '');
          this.server.to(`conv:${convId}`).emit(payload.type, payload);
        } else if (channel.startsWith('presence:tenant:')) {
          const tenantId = channel.replace(/^presence:tenant:/, '');
          this.server.to(`t:${tenantId}`).emit('presence:update', payload);
        } else if (channel.startsWith('typing:conv:')) {
          const convId = channel.replace(/^typing:conv:/, '');
          this.server.to(`conv:${convId}`).emit('typing', payload);
        }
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
      // Per-user room for direct notifications (e.g. reminders)
      await client.join(`user:${user.id}`);
      await this.presence.handleConnect(user.id, tenantId);

      this.logger.debug(`Connected: ${client.id} user=${user.id} tenant=${tenantId}`);
      client.emit('connected', { userId: user.id });
    } catch (err) {
      this.logger.error('handleConnection error', err);
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket): void {
    const authed = client as AuthenticatedSocket;
    if (authed.user && authed.tenantId) {
      void this.presence.handleDisconnect(authed.user.id, authed.tenantId);
    }
    this.logger.debug(`Disconnected: ${client.id}`);
  }

  @SubscribeMessage('heartbeat')
  async handleHeartbeat(@ConnectedSocket() client: AuthenticatedSocket): Promise<void> {
    if (!client.user) return;
    await this.presence.handleHeartbeat(client.user.id, client.tenantId);
  }

  @SubscribeMessage('typing')
  async handleTyping(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { conversationId: string; isTyping: boolean },
  ): Promise<void> {
    if (!client.user || !data?.conversationId) return;
    await this.typing.setTyping(client.user.id, data.conversationId, data.isTyping ?? true);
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

  // AC6: Reconnect replay — client sends { conversationId, lastSeq } after reconnect;
  // server replies with all messages with seq > lastSeq so no messages are missed.
  @SubscribeMessage('sync')
  async handleSync(
    @ConnectedSocket() client: AuthenticatedSocket,
    @MessageBody() data: { conversationId: string; lastSeq: number },
  ): Promise<void> {
    if (!client.user || !data?.conversationId) return;

    const lastSeq = typeof data.lastSeq === 'number' ? data.lastSeq : 0;

    const missed = await this.db
      .select()
      .from(schema.messages)
      .where(
        and(
          eq(schema.messages.conversationId, data.conversationId),
          gt(schema.messages.seq, lastSeq),
        ),
      )
      .orderBy(asc(schema.messages.seq))
      .limit(200);

    client.emit('sync:replay', {
      conversationId: data.conversationId,
      messages: missed,
      count: missed.length,
    });
  }

  static wsTokenPrefix(): string {
    return WS_TOKEN_PREFIX;
  }

  static wsTokenTtl(): number {
    return WS_TOKEN_TTL;
  }
}
