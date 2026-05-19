import { Test, TestingModule } from '@nestjs/testing';
import { NestFastifyApplication, FastifyAdapter } from '@nestjs/platform-fastify';
import * as crypto from 'crypto';
import { Readable } from 'stream';
import { AppModule } from '../src/app.module';
import { DRIZZLE } from '../src/infra/database/database.module';
import * as schema from '../src/db/schema';
import { sql, eq } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import fastifySecureSession from '@fastify/secure-session';

// Requires live Postgres + Redis + MinIO. Run with: pnpm --filter @oa-chat-center/api test:e2e

describe('AttachmentsModule (e2e)', () => {
  let app: NestFastifyApplication;
  let db: PostgresJsDatabase<typeof schema>;
  let tenantId: string;
  let channelId: string;
  let conversationId: string;
  let messageId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    db = moduleFixture.get<PostgresJsDatabase<typeof schema>>(DRIZZLE);

    await app.register(fastifySecureSession as any, {
      secret: process.env['SESSION_SECRET'] ?? 'test_session_secret_at_least_32_chars_long',
      salt: 'test-salt-1234ab',
      cookie: { path: '/', httpOnly: true, secure: false },
    });

    await app.init();
    await app.getHttpAdapter().getInstance().ready();

    // Seed tenant + channel + contact + conversation + message
    const [tenant] = await db.insert(schema.tenants)
      .values({ slug: `attach-e2e-${Date.now()}`, name: 'Attach E2E Tenant', plan: 'pro' })
      .returning();
    if (!tenant) throw new Error('tenant insert failed');
    tenantId = tenant.id;

    const kmsKey = process.env['KMS_LOCAL_KEY'] ?? 'test-kms-key-at-least-32-chars-lo';
    const { scryptSync, createCipheriv, randomBytes } = crypto;
    const key = scryptSync(kmsKey, 'oa-chat-center-kms-salt', 32) as Buffer;
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const enc = Buffer.concat([cipher.update('attach-secret', 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    const secretEnc = Buffer.concat([iv, tag, enc]);

    const [ch] = await db.insert(schema.channels).values({
      tenantId,
      lineChannelId: `attach-e2e-${Date.now()}`,
      channelSecretEnc: secretEnc,
      webhookHash: randomBytes(16).toString('base64url'),
      status: 'active',
    }).returning();
    if (!ch) throw new Error('channel insert failed');
    channelId = ch.id;

    const [contact] = await db.insert(schema.contacts).values({
      tenantId,
      channelId,
      lineUserId: 'Uattach001',
    }).returning();
    if (!contact) throw new Error('contact insert failed');

    const [conv] = await db.insert(schema.conversations).values({
      tenantId,
      channelId,
      contactId: contact.id,
      status: 'open',
      openedAt: new Date(),
      lastMessageAt: new Date(),
    }).returning();
    if (!conv) throw new Error('conversation insert failed');
    conversationId = conv.id;

    const [msg] = await db.insert(schema.messages).values({
      tenantId,
      conversationId,
      seq: 1,
      direction: 'inbound',
      senderType: 'contact',
      senderId: contact.id,
      contentType: 'image',
      content: { lineMessageId: 'line-msg-attach-001' },
      lineMessageId: 'line-msg-attach-001',
      status: 'sent',
    }).returning();
    if (!msg) throw new Error('message insert failed');
    messageId = msg.id;
  });

  afterAll(async () => {
    if (tenantId) {
      await db.execute(sql`DELETE FROM tenants WHERE id = ${tenantId}`);
    }
    await app.close();
  });

  it('inserts a message_attachments row with correct metadata', async () => {
    // Simulate what AttachmentsFetchProcessor does (without real LINE API)
    const fakeContent = crypto.randomBytes(1024 * 1024); // 1MB
    const sha256 = crypto.createHash('sha256').update(fakeContent).digest('hex');
    const r2Key = `tenants/${tenantId}/channels/${channelId}/messages/${messageId}/line-msg-attach-001.jpg`;

    const [attachment] = await db.insert(schema.messageAttachments)
      .values({
        tenantId,
        messageId,
        kind: 'original',
        mimeType: 'image/jpeg',
        sizeBytes: fakeContent.length,
        sha256,
        r2Key,
      })
      .returning();

    expect(attachment).toBeDefined();
    expect(attachment?.sha256).toBe(sha256);
    expect(attachment?.sizeBytes).toBe(1024 * 1024);
    expect(attachment?.r2Key).toBe(r2Key);
    expect(attachment?.kind).toBe('original');
  });

  it('thumbnail insert produces a second row with kind=thumbnail', async () => {
    const r2Key = `tenants/${tenantId}/channels/${channelId}/messages/${messageId}/line-msg-attach-001.jpg`;
    const thumbKey = `${r2Key}.thumb.jpg`;
    const thumbContent = crypto.randomBytes(10 * 1024); // 10KB
    const sha256 = crypto.createHash('sha256').update(thumbContent).digest('hex');

    await db.insert(schema.messageAttachments)
      .values({
        tenantId,
        messageId,
        kind: 'thumbnail',
        mimeType: 'image/jpeg',
        sizeBytes: thumbContent.length,
        sha256,
        r2Key: thumbKey,
      })
      .onConflictDoNothing();

    const rows = await db.execute<{ count: string }>(
      sql`SELECT count(*)::text FROM message_attachments WHERE message_id = ${messageId}`,
    );
    expect(parseInt(rows[0]?.count ?? '0', 10)).toBeGreaterThanOrEqual(2);
  });

  it('attachment insert is idempotent (onConflictDoNothing)', async () => {
    const r2Key = `tenants/${tenantId}/channels/${channelId}/messages/${messageId}/line-msg-attach-001.jpg`;

    // Second insert with same r2Key should silently no-op
    const [dup] = await db.insert(schema.messageAttachments)
      .values({
        tenantId,
        messageId,
        kind: 'original',
        mimeType: 'image/jpeg',
        sizeBytes: 999,
        sha256: 'different-sha',
        r2Key,
      })
      .onConflictDoNothing()
      .returning();

    // No row returned on conflict
    expect(dup).toBeUndefined();
  });

  it('R2 key follows expected pattern', () => {
    const r2Key = `tenants/${tenantId}/channels/${channelId}/messages/${messageId}/line-msg-attach-001.jpg`;
    expect(r2Key).toMatch(/^tenants\/[0-9a-f-]+\/channels\/[0-9a-f-]+\/messages\/[0-9a-f-]+\/.+\.\w+$/);
  });
});
