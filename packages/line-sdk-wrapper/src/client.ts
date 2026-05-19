import * as crypto from 'crypto';
import * as line from '@line/bot-sdk';
import * as prom from 'prom-client';
import { mintAccessToken } from './token';
import { verifySignature } from './signature';
import { createMetrics, type LineMetrics } from './metrics';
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

function isAssertionSource(src: TokenSource): src is AssertionTokenSource {
  return 'assertionSigningKey' in src;
}

export class LineClient {
  private readonly channelSecret: string;
  private readonly channelId: string;
  private readonly tokenSource: TokenSource;
  readonly metrics: LineMetrics;
  readonly methods: LineMethods;

  constructor(opts: LineClientOptions) {
    this.channelId = opts.channelId;
    this.channelSecret = opts.channelSecret;
    this.tokenSource = opts.tokenSource;
    this.metrics = createMetrics(opts.metricsRegistry);

    const getToken = async (): Promise<string> => {
      if (isAssertionSource(this.tokenSource)) {
        return mintAccessToken(this.tokenSource.channelId, this.tokenSource.assertionSigningKey);
      }
      return this.tokenSource.staticToken;
    };

    const getClient = async () => {
      const token = await getToken();
      return new line.messagingApi.MessagingApiClient({ channelAccessToken: token });
    };

    const getBlobClient = async () => {
      const token = await getToken();
      return new line.messagingApi.MessagingApiBlobClient({ channelAccessToken: token });
    };

    this.methods = new LineMethods(getClient, getBlobClient, this.metrics);
  }

  verifySignature(rawBody: Buffer, signature: string): boolean {
    return verifySignature(this.channelSecret, rawBody, signature);
  }

  replyMessage(...args: Parameters<LineMethods['replyMessage']>) { return this.methods.replyMessage(...args); }
  pushMessage(...args: Parameters<LineMethods['pushMessage']>) { return this.methods.pushMessage(...args); }
  multicast(...args: Parameters<LineMethods['multicast']>) { return this.methods.multicast(...args); }
  broadcast(...args: Parameters<LineMethods['broadcast']>) { return this.methods.broadcast(...args); }
  narrowcast(...args: Parameters<LineMethods['narrowcast']>) { return this.methods.narrowcast(...args); }
  getMessageContent(...args: Parameters<LineMethods['getMessageContent']>) { return this.methods.getMessageContent(...args); }
  getProfile(...args: Parameters<LineMethods['getProfile']>) { return this.methods.getProfile(...args); }
  getGroupMemberProfile(...args: Parameters<LineMethods['getGroupMemberProfile']>) { return this.methods.getGroupMemberProfile(...args); }
  setRichMenu(...args: Parameters<LineMethods['setRichMenu']>) { return this.methods.setRichMenu(...args); }
  setDefaultRichMenu(...args: Parameters<LineMethods['setDefaultRichMenu']>) { return this.methods.setDefaultRichMenu(...args); }
}
