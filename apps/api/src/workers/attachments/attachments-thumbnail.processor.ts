import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { eq } from 'drizzle-orm';
import { Readable } from 'stream';
import * as crypto from 'crypto';
import sharp from 'sharp';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { Upload } from '@aws-sdk/lib-storage';
import { S3Client } from '@aws-sdk/client-s3';
import { ConfigService } from '@nestjs/config';
import { DRIZZLE } from '../../infra/database/database.module';
import * as schema from '../../db/schema';
import { R2Service } from '../../infra/r2/r2.service';

const THUMB_SIZE = 256;

interface ThumbnailJobData {
  attachmentId: string;
  r2Key: string;
  mimeType: string;
}

@Processor('attachments.thumbnail', { concurrency: 5 })
export class AttachmentsThumbnailProcessor extends WorkerHost {
  private readonly logger = new Logger(AttachmentsThumbnailProcessor.name);
  private readonly s3Client: S3Client;
  private readonly bucket: string;

  constructor(
    @Inject(DRIZZLE) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly r2: R2Service,
    private readonly config: ConfigService,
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

  async process(job: Job<ThumbnailJobData>): Promise<void> {
    const { attachmentId, r2Key, mimeType } = job.data;

    const [original] = await this.db
      .select()
      .from(schema.messageAttachments)
      .where(eq(schema.messageAttachments.id, attachmentId))
      .limit(1);

    if (!original) {
      this.logger.warn(`AttachmentsThumbnail: attachment ${attachmentId} not found`);
      return;
    }

    // Download original from R2
    const sourceStream = await this.r2.download(r2Key);

    // Resize to 256px JPEG using sharp
    const resizer = sharp().resize(THUMB_SIZE, THUMB_SIZE, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 80 });

    const chunks: Buffer[] = [];
    const thumbStream = sourceStream.pipe(resizer);

    for await (const chunk of thumbStream) {
      chunks.push(chunk as Buffer);
    }

    const thumbBuffer = Buffer.concat(chunks);
    const sha256 = crypto.createHash('sha256').update(thumbBuffer).digest('hex');
    const thumbKey = `${r2Key}.thumb.jpg`;

    const upload = new Upload({
      client: this.s3Client,
      params: {
        Bucket: this.bucket,
        Key: thumbKey,
        Body: Readable.from(thumbBuffer),
        ContentType: 'image/jpeg',
      },
    });
    await upload.done();

    await this.db
      .insert(schema.messageAttachments)
      .values({
        tenantId: original.tenantId,
        messageId: original.messageId,
        kind: 'thumbnail',
        mimeType: 'image/jpeg',
        sizeBytes: thumbBuffer.length,
        sha256,
        r2Key: thumbKey,
      })
      .onConflictDoNothing();

    this.logger.log(`AttachmentsThumbnail: generated ${THUMB_SIZE}px thumbnail at ${thumbKey}`);
  }
}
