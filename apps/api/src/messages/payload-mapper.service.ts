import { Injectable } from '@nestjs/common';

export interface LineMessagePayload {
  type: string;
  [key: string]: unknown;
}

@Injectable()
export class PayloadMapperService {
  toLinePayload(contentType: string, content: Record<string, unknown>): LineMessagePayload {
    switch (contentType) {
      case 'text':
        return { type: 'text', text: String(content['text'] ?? '') };

      case 'sticker':
        return {
          type: 'sticker',
          packageId: String(content['packageId'] ?? ''),
          stickerId: String(content['stickerId'] ?? ''),
        };

      case 'image':
        return {
          type: 'image',
          originalContentUrl: String(content['originalContentUrl'] ?? ''),
          previewImageUrl: String(content['previewImageUrl'] ?? content['originalContentUrl'] ?? ''),
        };

      case 'flex':
        return {
          type: 'flex',
          altText: String(content['altText'] ?? 'Message'),
          contents: content['contents'] ?? {},
        };

      default:
        return { type: 'text', text: JSON.stringify(content) };
    }
  }
}
