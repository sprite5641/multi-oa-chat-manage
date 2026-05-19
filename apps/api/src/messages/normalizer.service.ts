import { Injectable } from '@nestjs/common';

export type ContentType =
  | 'text'
  | 'sticker'
  | 'image'
  | 'video'
  | 'audio'
  | 'location'
  | 'file'
  | 'postback'
  | 'follow'
  | 'unfollow'
  | 'member_joined'
  | 'unsend'
  | 'account_link'
  | 'unknown';

export type LineSourceType = 'user' | 'group' | 'room';

export interface NormalizedMessage {
  contentType: ContentType;
  content: Record<string, unknown>;
  lineMessageId: string | null;
  replyToken: string | null;
  replyTokenExpiresAt: Date | null;
  hasBinaryContent: boolean;
  /** Source type extracted from the LINE event source field */
  sourceType: LineSourceType;
  /** LINE group/room ID — set when sourceType is 'group' or 'room' */
  lineGroupId: string | null;
  /** LINE user ID of the sender — always set when userId present in source */
  senderLineUserId: string | null;
}

interface LineEventSource {
  type?: string;
  userId?: string;
  groupId?: string;
  roomId?: string;
}

interface LineEvent {
  type: string;
  webhookEventId?: string;
  replyToken?: string;
  source?: LineEventSource;
  message?: {
    id?: string;
    type?: string;
    text?: string;
    packageId?: string;
    stickerId?: string;
    title?: string;
    address?: string;
    latitude?: number;
    longitude?: number;
    fileName?: string;
    fileSize?: number;
    duration?: number;
    [key: string]: unknown;
  };
  postback?: { data?: string; params?: unknown };
  joined?: { members?: unknown[] };
  unsend?: { messageId?: string };
  link?: { result?: string; nonce?: string };
  [key: string]: unknown;
}

const BINARY_TYPES = new Set(['image', 'video', 'audio', 'file']);
const REPLY_TOKEN_TTL_MS = 30_000;

@Injectable()
export class NormalizerService {
  normalize(event: LineEvent): NormalizedMessage {
    const replyToken = event.replyToken ?? null;
    const replyTokenExpiresAt = replyToken ? new Date(Date.now() + REPLY_TOKEN_TTL_MS) : null;

    // Extract source metadata
    const srcType = event.source?.type;
    const sourceType: LineSourceType =
      srcType === 'group' ? 'group' : srcType === 'room' ? 'room' : 'user';
    const lineGroupId = event.source?.groupId ?? event.source?.roomId ?? null;
    const senderLineUserId = event.source?.userId ?? null;

    switch (event.type) {
      case 'message':
        return this.normalizeMessage(event, replyToken, replyTokenExpiresAt, sourceType, lineGroupId, senderLineUserId);
      case 'postback':
        return {
          contentType: 'postback',
          content: { data: event.postback?.data, params: event.postback?.params },
          lineMessageId: null,
          replyToken,
          replyTokenExpiresAt,
          hasBinaryContent: false,
          sourceType,
          lineGroupId,
          senderLineUserId,
        };
      case 'follow':
        return { contentType: 'follow', content: {}, lineMessageId: null, replyToken, replyTokenExpiresAt, hasBinaryContent: false, sourceType, lineGroupId, senderLineUserId };
      case 'unfollow':
        return { contentType: 'unfollow', content: {}, lineMessageId: null, replyToken: null, replyTokenExpiresAt: null, hasBinaryContent: false, sourceType, lineGroupId, senderLineUserId };
      case 'memberJoined':
        return { contentType: 'member_joined', content: { members: event.joined?.members }, lineMessageId: null, replyToken, replyTokenExpiresAt, hasBinaryContent: false, sourceType, lineGroupId, senderLineUserId };
      case 'unsend':
        return { contentType: 'unsend', content: { messageId: event.unsend?.messageId }, lineMessageId: null, replyToken: null, replyTokenExpiresAt: null, hasBinaryContent: false, sourceType, lineGroupId, senderLineUserId };
      case 'accountLink':
        return { contentType: 'account_link', content: { result: event.link?.result, nonce: event.link?.nonce }, lineMessageId: null, replyToken, replyTokenExpiresAt, hasBinaryContent: false, sourceType, lineGroupId, senderLineUserId };
      default:
        return { contentType: 'unknown', content: { raw: event }, lineMessageId: null, replyToken, replyTokenExpiresAt, hasBinaryContent: false, sourceType, lineGroupId, senderLineUserId };
    }
  }

  private normalizeMessage(
    event: LineEvent,
    replyToken: string | null,
    replyTokenExpiresAt: Date | null,
    sourceType: LineSourceType,
    lineGroupId: string | null,
    senderLineUserId: string | null,
  ): NormalizedMessage {
    const msg = event.message ?? {};
    const msgType = msg.type ?? 'unknown';
    const lineMessageId = msg.id ?? null;
    const hasBinaryContent = BINARY_TYPES.has(msgType);
    const src = { sourceType, lineGroupId, senderLineUserId };

    switch (msgType) {
      case 'text':
        return { contentType: 'text', content: { text: msg.text }, lineMessageId, replyToken, replyTokenExpiresAt, hasBinaryContent: false, ...src };
      case 'sticker':
        return { contentType: 'sticker', content: { packageId: msg.packageId, stickerId: msg.stickerId }, lineMessageId, replyToken, replyTokenExpiresAt, hasBinaryContent: false, ...src };
      case 'image':
        return { contentType: 'image', content: { lineMessageId }, lineMessageId, replyToken, replyTokenExpiresAt, hasBinaryContent: true, ...src };
      case 'video':
        return { contentType: 'video', content: { lineMessageId, duration: msg.duration }, lineMessageId, replyToken, replyTokenExpiresAt, hasBinaryContent: true, ...src };
      case 'audio':
        return { contentType: 'audio', content: { lineMessageId, duration: msg.duration }, lineMessageId, replyToken, replyTokenExpiresAt, hasBinaryContent: true, ...src };
      case 'location':
        return { contentType: 'location', content: { title: msg.title, address: msg.address, latitude: msg.latitude, longitude: msg.longitude }, lineMessageId, replyToken, replyTokenExpiresAt, hasBinaryContent: false, ...src };
      case 'file':
        return { contentType: 'file', content: { fileName: msg.fileName, fileSize: msg.fileSize }, lineMessageId, replyToken, replyTokenExpiresAt, hasBinaryContent: true, ...src };
      default:
        return { contentType: 'unknown', content: { raw: msg }, lineMessageId, replyToken, replyTokenExpiresAt, hasBinaryContent, ...src };
    }
  }
}
