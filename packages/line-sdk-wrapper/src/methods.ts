import * as line from '@line/bot-sdk';
import { Readable } from 'stream';
import { withRetry } from './retry';
import type { LineMetrics } from './metrics';

type MessagingApiClient = line.messagingApi.MessagingApiClient;
type MessagingApiBlobClient = line.messagingApi.MessagingApiBlobClient;

export class LineMethods {
  constructor(
    private readonly getClient: () => Promise<MessagingApiClient>,
    private readonly getBlobClient: () => Promise<MessagingApiBlobClient>,
    private readonly metrics: LineMetrics,
  ) {}

  private async call<T>(op: string, fn: (client: MessagingApiClient) => Promise<T>): Promise<T> {
    const end = this.metrics.callDuration.startTimer({ op });
    try {
      const client = await this.getClient();
      const result = await withRetry(() => fn(client));
      end({ result: 'success' });
      this.metrics.callTotal.inc({ op, result: 'success' });
      return result;
    } catch (err) {
      end({ result: 'error' });
      this.metrics.callTotal.inc({ op, result: 'error' });
      throw err;
    }
  }

  async replyMessage(replyToken: string, messages: line.messagingApi.Message[]): Promise<line.messagingApi.ReplyMessageResponse> {
    return this.call('replyMessage', (c) => c.replyMessage({ replyToken, messages }));
  }

  async pushMessage(to: string, messages: line.messagingApi.Message[]): Promise<line.messagingApi.PushMessageResponse> {
    return this.call('pushMessage', (c) => c.pushMessage({ to, messages }));
  }

  async multicast(to: string[], messages: line.messagingApi.Message[]): Promise<line.messagingApi.MulticastResponse> {
    return this.call('multicast', (c) => c.multicast({ to, messages }));
  }

  async broadcast(messages: line.messagingApi.Message[]): Promise<line.messagingApi.BroadcastResponse> {
    return this.call('broadcast', (c) => c.broadcast({ messages }));
  }

  async narrowcast(request: line.messagingApi.NarrowcastRequest): Promise<line.messagingApi.NarrowcastResponse> {
    return this.call('narrowcast', (c) => c.narrowcast(request));
  }

  async getMessageContent(messageId: string): Promise<Readable> {
    const end = this.metrics.callDuration.startTimer({ op: 'getMessageContent' });
    try {
      const blobClient = await this.getBlobClient();
      const result = await withRetry(() => blobClient.getMessageContent(messageId));
      end({ result: 'success' });
      this.metrics.callTotal.inc({ op: 'getMessageContent', result: 'success' });
      return result as unknown as Readable;
    } catch (err) {
      end({ result: 'error' });
      this.metrics.callTotal.inc({ op: 'getMessageContent', result: 'error' });
      throw err;
    }
  }

  async getProfile(userId: string): Promise<line.messagingApi.UserProfileResponse> {
    return this.call('getProfile', (c) => c.getProfile(userId));
  }

  async getGroupMemberProfile(groupId: string, userId: string): Promise<line.messagingApi.GroupMemberProfileResponse> {
    return this.call('getGroupMemberProfile', (c) => c.getGroupMemberProfile(groupId, userId));
  }

  async setRichMenu(richMenuId: string, userId: string): Promise<line.messagingApi.LinkRichMenuToUserResponse> {
    return this.call('setRichMenu', (c) => c.linkRichMenuToUser(userId, richMenuId));
  }

  async setDefaultRichMenu(richMenuId: string): Promise<line.messagingApi.SetDefaultRichMenuResponse> {
    return this.call('setDefaultRichMenu', (c) => c.setDefaultRichMenu(richMenuId));
  }
}
