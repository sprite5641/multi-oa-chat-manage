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

export interface NormalizedMessage {
  contentType: ContentType;
  content: Record<string, unknown>;
  lineMessageId: string | null;
  replyToken: string | null;
  replyTokenExpiresAt: Date | null;
  hasBinaryContent: boolean;
}

interface LineEvent {
  type: string;
  webhookEventId?: string;
  replyToken?: string;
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

    switch (event.type) {
      case 'message':
        return this.normalizeMessage(event, replyToken, replyTokenExpiresAt);
      case 'postback':
        return {
          contentType: 'postback',
          content: { data: event.postback?.data, params: event.postback?.params },
          lineMessageId: null,
          replyToken,
          replyTokenExpiresAt,
          hasBinaryContent: false,
        };
      case 'follow':
        return { contentType: 'follow', content: {}, lineMessageId: null, replyToken, replyTokenExpiresAt, hasBinaryContent: false };
      case 'unfollow':
        return { contentType: 'unfollow', content: {}, lineMessageId: null, replyToken: null, replyTokenExpiresAt: null, hasBinaryContent: false };
      case 'memberJoined':
        return { contentType: 'member_joined', content: { members: event.joined?.members }, lineMessageId: null, replyToken, replyTokenExpiresAt, hasBinaryContent: false };
      case 'unsend':
        return { contentType: 'unsend', content: { messageId: event.unsend?.messageId }, lineMessageId: null, replyToken: null, replyTokenExpiresAt: null, hasBinaryContent: false };
      case 'accountLink':
        return { contentType: 'account_link', content: { result: event.link?.result, nonce: event.link?.nonce }, lineMessageId: null, replyToken, replyTokenExpiresAt, hasBinaryContent: false };
      default:
        return { contentType: 'unknown', content: { raw: event }, lineMessageId: null, replyToken, replyTokenExpiresAt, hasBinaryContent: false };
    }
  }

  private normalizeMessage(
    event: LineEvent,
    replyToken: string | null,
    replyTokenExpiresAt: Date | null,
  ): NormalizedMessage {
    const msg = event.message ?? {};
    const msgType = msg.type ?? 'unknown';
    const lineMessageId = msg.id ?? null;
    const hasBinaryContent = BINARY_TYPES.has(msgType);

    switch (msgType) {
      case 'text':
        return { contentType: 'text', content: { text: msg.text }, lineMessageId, replyToken, replyTokenExpiresAt, hasBinaryContent: false };
      case 'sticker':
        return { contentType: 'sticker', content: { packageId: msg.packageId, stickerId: msg.stickerId }, lineMessageId, replyToken, replyTokenExpiresAt, hasBinaryContent: false };
      case 'image':
        return { contentType: 'image', content: { lineMessageId }, lineMessageId, replyToken, replyTokenExpiresAt, hasBinaryContent: true };
      case 'video':
        return { contentType: 'video', content: { lineMessageId, duration: msg.duration }, lineMessageId, replyToken, replyTokenExpiresAt, hasBinaryContent: true };
      case 'audio':
        return { contentType: 'audio', content: { lineMessageId, duration: msg.duration }, lineMessageId, replyToken, replyTokenExpiresAt, hasBinaryContent: true };
      case 'location':
        return { contentType: 'location', content: { title: msg.title, address: msg.address, latitude: msg.latitude, longitude: msg.longitude }, lineMessageId, replyToken, replyTokenExpiresAt, hasBinaryContent: false };
      case 'file':
        return { contentType: 'file', content: { fileName: msg.fileName, fileSize: msg.fileSize }, lineMessageId, replyToken, replyTokenExpiresAt, hasBinaryContent: true };
      default:
        return { contentType: 'unknown', content: { raw: msg }, lineMessageId, replyToken, replyTokenExpiresAt, hasBinaryContent };
    }
  }
}
