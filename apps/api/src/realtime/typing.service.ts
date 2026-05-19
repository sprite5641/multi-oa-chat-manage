import { Injectable, Inject } from '@nestjs/common';
import type Redis from 'ioredis';
import { REDIS } from '../infra/redis/redis.module';

const TYPING_TTL_MS = 5000;
// Token-bucket: 1 event per 2s per (userId, conversationId)
const RATE_LIMIT_TTL_SECONDS = 2;
const TYPING_CHANNEL_PREFIX = 'typing:conv:';

export interface TypingEvent {
  userId: string;
  conversationId: string;
  isTyping: boolean;
  expiresAt: number;
}

@Injectable()
export class TypingService {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  private rateLimitKey(userId: string, conversationId: string): string {
    return `typing:ratelimit:${userId}:${conversationId}`;
  }

  async setTyping(userId: string, conversationId: string, isTyping: boolean): Promise<boolean> {
    // Rate-limit: SET NX EX 2 — if key exists, suppress this event
    const rateLimitKey = this.rateLimitKey(userId, conversationId);
    const acquired = await this.redis.set(rateLimitKey, '1', 'EX', RATE_LIMIT_TTL_SECONDS, 'NX');
    if (!acquired) {
      // Suppressed — rate limit active
      return false;
    }

    const event: TypingEvent = {
      userId,
      conversationId,
      isTyping,
      expiresAt: Date.now() + TYPING_TTL_MS,
    };

    await this.redis.publish(
      `${TYPING_CHANNEL_PREFIX}${conversationId}`,
      JSON.stringify(event),
    );

    return true;
  }
}
