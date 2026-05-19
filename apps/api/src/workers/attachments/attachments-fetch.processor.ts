import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Job, Queue } from 'bullmq';
import { eq } from 'drizzle-orm';
import { pipeline } from 'stream/promises';
import { PassThrough } from 'stream';
import * as crypto from 'crypto';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { Upload } from '@aws-sdk/lib-storage';
import { S3Client } from '@aws-sdk/client-s3';
import { ConfigService } from '@nestjs/config';
import { DRIZZLE } from '../../infra/database/database.module';
import * as schema from '../../db/schema';
import { LineTokenService } from '../../channels/line-token.service';

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'audio/mpeg': 'mp3',
  'audio/m4a': 'm4a',
  'application/octet-stream': 'bin',
};

function extFromMime(mime: string): string {
  return MIME_TO_EXT[mime] ?? mime.split('/')[1] ?? 'bin';
}

interface FetchJobData {
  messageId: string;
}

@Processor('attachments.fetch', { concurrency: 10 })
export class AttachmentsFetchProcessor extends WorkerHost {
  private readonly logger = new Logger(AttachmentsFetchProcessor.name);
  private readonly s3Client: S3Client;
  private readonly bucket: string;

  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly lineToken: LineTokenService,
    private readonly config: ConfigService,
    @InjectQueue('attachments.thumbnail') private readonly thumbnailQueue: Queue,
  ) {
    super();
    const endpoint = config.get<string>('MINIO_ENDPOINT') ?? 'http://localhost:9000';
    this.bucket = config.get<string>('MINIO_BUCKET') ?? 'oa-chat-attachments';
    this.s3Client = new S3Client({
      endpoint,
      region: 'auto',
      credentials: {
        accessKeyId: config.get<string>('MINIO_ACCESS_KEY') ?? 'minio_admin',
        secretAccessKey: config.get<string>('MINIO_SECRET_KEY') ?? '',
      },
      forcePathStyle: true,
    });
  }

  async process(job: Job<FetchJobData>): Promise<void> {
    const { messageId } = job.data;

    const [msg] = await this.db
      .select()
      .from(schema.messages)
      .where(eq(schema.messages.id, messageId))
      .limit(1);

    if (!msg?.lineMessageId) {
      this.logger.warn(`AttachmentsFetch: message ${messageId} has no lineMessageId`);
      return;
    }

    const [conv] = await this.db
      .select()
      .from(schema.conversations)
      .where(eq(schema.conversations.id, msg.conversationId))
      .limit(1);
    if (!conv) throw new Error(`Conversation not found for message ${messageId}`);

    const channel = await this.db
      .select()
      .from(schema.channels)
      .where(eq(schema.channels.id, conv.channelId))
      .limit(1)
      .then((rows) => rows[0]);
    if (!channel) throw new Error(`Channel not found: ${conv.channelId}`);

    const client = this.lineToken.getClientForChannel(channel);
    const contentStream = await client.getMessageContent(msg.lineMessageId);

    // Detect MIME from content-type header (stream may expose it via headers property)
    const streamAny = contentStream as NodeJS.ReadableStream & { headers?: Record<string, string> };
    const mimeType = streamAny.headers?.['content-type'] ?? 'application/octet-stream';
    const ext = extFromMime(mimeType);
    const r2Key = `tenants/${msg.tenantId}/channels/${conv.channelId}/messages/${messageId}/${msg.lineMessageId}.${ext}`;

    // Stream through: sha256 hash + size counting + S3 multipart upload
    const hashStream = crypto.createHash('sha256');
    const passThrough = new PassThrough();
    let sizeBytes = 0;

    passThrough.on('data', (chunk: Buffer) => {
      sizeBytes += chunk.length;
      hashStream.update(chunk);
    });

    const upload = new Upload({
      client: this.s3Client,
      params: {
        Bucket: this.bucket,
        Key: r2Key,
        Body: passThrough,
        ContentType: mimeType,
      },
    });

    await Promise.all([
      pipeline(contentStream as NodeJS.ReadableStream, passThrough),
      upload.done(),
    ]);

    const sha256 = hashStream.digest('hex');

    const [attachment] = await this.db
      .insert(schema.messageAttachments)
      .values({
        tenantId: msg.tenantId,
        messageId,
        kind: 'original',
        mimeType,
        sizeBytes,
        sha256,
        r2Key,
      })
      .onConflictDoNothing()
      .returning();

    if (!attachment) {
      this.logger.debug(`AttachmentsFetch: attachment already exists for message ${messageId}`);
      return;
    }

    this.logger.log(`AttachmentsFetch: stored ${sizeBytes} bytes at ${r2Key} (sha256: ${sha256})`);

    // Enqueue thumbnail generation for images
    if (mimeType.startsWith('image/')) {
      await this.thumbnailQueue.add(
        'generate',
        { attachmentId: attachment.id, r2Key, mimeType },
        {
          jobId: `thumb-${attachment.id}`,
          attempts: 3,
          backoff: { type: 'exponential', delay: 1000 },
        },
      );
    }
  }
}
