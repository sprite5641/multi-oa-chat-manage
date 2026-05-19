export interface LineChannelCredentials {
  channelId: string;
  channelSecret: string;
  assertionSigningKeyId?: string;
}

export interface LinePushMessagePayload {
  to: string;
  messages: LineMessage[];
}

export interface LineMessage {
  type: string;
  [key: string]: unknown;
}
