import * as line from '@line/bot-sdk';
import { Readable } from 'stream';
import type { LineMetrics } from './metrics';
type MessagingApiClient = line.messagingApi.MessagingApiClient;
type MessagingApiBlobClient = line.messagingApi.MessagingApiBlobClient;
export declare class LineMethods {
    private readonly getClient;
    private readonly getBlobClient;
    private readonly metrics;
    constructor(getClient: () => Promise<MessagingApiClient>, getBlobClient: () => Promise<MessagingApiBlobClient>, metrics: LineMetrics);
    private call;
    replyMessage(replyToken: string, messages: line.messagingApi.Message[]): Promise<line.messagingApi.ReplyMessageResponse>;
    pushMessage(to: string, messages: line.messagingApi.Message[]): Promise<line.messagingApi.PushMessageResponse>;
    multicast(to: string[], messages: line.messagingApi.Message[]): Promise<unknown>;
    broadcast(messages: line.messagingApi.Message[]): Promise<unknown>;
    narrowcast(request: line.messagingApi.NarrowcastRequest): Promise<unknown>;
    getMessageContent(messageId: string): Promise<Readable>;
    getProfile(userId: string): Promise<line.messagingApi.UserProfileResponse>;
    getGroupMemberProfile(groupId: string, userId: string): Promise<line.messagingApi.GroupUserProfileResponse>;
    setRichMenu(richMenuId: string, userId: string): Promise<unknown>;
    setDefaultRichMenu(richMenuId: string): Promise<unknown>;
}
export {};
//# sourceMappingURL=methods.d.ts.map