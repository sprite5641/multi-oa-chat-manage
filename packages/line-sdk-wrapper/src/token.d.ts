import * as crypto from 'crypto';
export interface TokenSource {
    staticToken?: string;
    assertion?: {
        channelId: string;
        privateKey: crypto.KeyObject;
    };
}
export declare function mintAccessToken(channelId: string, privateKey: crypto.KeyObject): Promise<string>;
export declare function clearTokenCache(channelId?: string): void;
//# sourceMappingURL=token.d.ts.map