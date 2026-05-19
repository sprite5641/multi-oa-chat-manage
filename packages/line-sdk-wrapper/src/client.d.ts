import * as crypto from 'crypto';
import * as line from '@line/bot-sdk';
import * as prom from 'prom-client';
import { type LineMetrics } from './metrics';
import { LineMethods } from './methods';
export interface StaticTokenSource {
    staticToken: string;
}
export interface AssertionTokenSource {
    channelId: string;
    assertionSigningKey: crypto.KeyObject;
}
export type TokenSource = StaticTokenSource | AssertionTokenSource;
export interface LineClientOptions {
    channelId: string;
    channelSecret: string;
    tokenSource: TokenSource;
    metricsRegistry?: prom.Registry;
}
export declare class LineClient {
    private readonly channelSecret;
    private readonly channelId;
    private readonly tokenSource;
    readonly metrics: LineMetrics;
    readonly methods: LineMethods;
    constructor(opts: LineClientOptions);
    verifySignature(rawBody: Buffer, signature: string): boolean;
    replyMessage(...args: Parameters<LineMethods['replyMessage']>): Promise<line.messagingApi.ReplyMessageResponse>;
    pushMessage(...args: Parameters<LineMethods['pushMessage']>): Promise<line.messagingApi.PushMessageResponse>;
    multicast(...args: Parameters<LineMethods['multicast']>): Promise<unknown>;
    broadcast(...args: Parameters<LineMethods['broadcast']>): Promise<unknown>;
    narrowcast(...args: Parameters<LineMethods['narrowcast']>): Promise<unknown>;
    getMessageContent(...args: Parameters<LineMethods['getMessageContent']>): Promise<import("stream").Readable>;
    getProfile(...args: Parameters<LineMethods['getProfile']>): Promise<line.messagingApi.UserProfileResponse>;
    getGroupMemberProfile(...args: Parameters<LineMethods['getGroupMemberProfile']>): Promise<line.messagingApi.GroupUserProfileResponse>;
    setRichMenu(...args: Parameters<LineMethods['setRichMenu']>): Promise<unknown>;
    setDefaultRichMenu(...args: Parameters<LineMethods['setDefaultRichMenu']>): Promise<unknown>;
}
//# sourceMappingURL=client.d.ts.map