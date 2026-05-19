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

  // Delegate all LINE API methods
  replyMessage = this.methods.replyMessage.bind(this.methods);
  pushMessage = this.methods.pushMessage.bind(this.methods);
  multicast = this.methods.multicast.bind(this.methods);
  broadcast = this.methods.broadcast.bind(this.methods);
  narrowcast = this.methods.narrowcast.bind(this.methods);
  getMessageContent = this.methods.getMessageContent.bind(this.methods);
  getProfile = this.methods.getProfile.bind(this.methods);
  getGroupMemberProfile = this.methods.getGroupMemberProfile.bind(this.methods);
  setRichMenu = this.methods.setRichMenu.bind(this.methods);
  setDefaultRichMenu = this.methods.setDefaultRichMenu.bind(this.methods);
}
