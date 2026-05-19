import {
  pgTable,
  uuid,
  text,
  boolean,
  timestamp,
  bigint,
  smallint,
  jsonb,
  inet,
  date,
  uniqueIndex,
  index,
  customType,
} from 'drizzle-orm/pg-core';
import { citext } from './citext';

const timestamptz = (name: string) => timestamp(name, { withTimezone: true });
const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() { return 'bytea'; },
});

export const tenants = pgTable('tenants', {
  id: uuid('id').primaryKey().defaultRandom(),
  slug: text('slug').unique().notNull(),
  name: text('name').notNull(),
  plan: text('plan').notNull().default('free'),
  status: text('status').notNull().default('active'),
  region: text('region').notNull().default('th'),
  dataResidency: text('data_residency').notNull().default('sg'),
  kmsDekId: text('kms_dek_id'),
  createdAt: timestamptz('created_at').notNull().defaultNow(),
  updatedAt: timestamptz('updated_at').notNull().defaultNow(),
});

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: citext('email').unique().notNull(),
  passwordHash: text('password_hash'),
  displayName: text('display_name').notNull(),
  avatarUrl: text('avatar_url'),
  totpSecretEnc: text('totp_secret_enc'),
  totpEnabled: boolean('totp_enabled').notNull().default(false),
  createdAt: timestamptz('created_at').notNull().defaultNow(),
  updatedAt: timestamptz('updated_at').notNull().defaultNow(),
});

export const memberships = pgTable(
  'memberships',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull(),
    status: text('status').notNull().default('active'),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (t) => ({
    uniqTenantUser: uniqueIndex('memberships_tenant_user_uniq').on(t.tenantId, t.userId),
    idxUser: index('idx_memberships_user').on(t.userId),
    idxTenant: index('idx_memberships_tenant').on(t.tenantId, t.status),
  }),
);

export const channels = pgTable(
  'channels',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    type: text('type').notNull().default('line'),
    lineChannelId: text('line_channel_id').notNull(),
    lineProviderId: text('line_provider_id'),
    channelSecretEnc: bytea('channel_secret_enc').notNull(),
    channelAccessTokenEnc: bytea('channel_access_token_enc'),
    assertionSigningKeyId: text('assertion_signing_key_id'),
    webhookHash: text('webhook_hash').unique().notNull(),
    displayName: text('display_name'),
    pictureUrl: text('picture_url'),
    status: text('status').notNull().default('pending'),
    webhookVerifiedAt: timestamptz('webhook_verified_at'),
    pushQuotaPeriodStart: date('push_quota_period_start'),
    pushCountInPeriod: bigint('push_count_in_period', { mode: 'number' }).notNull().default(0),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    updatedAt: timestamptz('updated_at').notNull().defaultNow(),
  },
  (t) => ({
    uniqTenantChannel: uniqueIndex('channels_tenant_line_channel_uniq').on(t.tenantId, t.lineChannelId),
    idxTenant: index('idx_channels_tenant').on(t.tenantId),
    idxWebhookHash: index('idx_channels_webhook_hash').on(t.webhookHash),
  }),
);

export const contacts = pgTable(
  'contacts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    channelId: uuid('channel_id').notNull().references(() => channels.id, { onDelete: 'cascade' }),
    lineUserId: text('line_user_id').notNull(),
    displayName: text('display_name'),
    pictureUrl: text('picture_url'),
    statusMessage: text('status_message'),
    language: text('language'),
    isBlocked: boolean('is_blocked').notNull().default(false),
    profileFetchedAt: timestamptz('profile_fetched_at'),
    tags: text('tags').array().notNull().default([]),
    metadata: jsonb('metadata').notNull().default({}),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    updatedAt: timestamptz('updated_at').notNull().defaultNow(),
  },
  (t) => ({
    uniqChannelLineUser: uniqueIndex('contacts_channel_line_user_uniq').on(t.channelId, t.lineUserId),
    idxTenant: index('idx_contacts_tenant').on(t.tenantId),
  }),
);

export const conversations = pgTable(
  'conversations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    channelId: uuid('channel_id').notNull().references(() => channels.id, { onDelete: 'cascade' }),
    contactId: uuid('contact_id').notNull().references(() => contacts.id, { onDelete: 'cascade' }),
    status: text('status').notNull().default('open'),
    assigneeId: uuid('assignee_id').references(() => users.id),
    priority: smallint('priority').notNull().default(0),
    nextSeq: bigint('next_seq', { mode: 'number' }).notNull().default(0),
    openedAt: timestamptz('opened_at').notNull().defaultNow(),
    firstResponseAt: timestamptz('first_response_at'),
    lastMessageAt: timestamptz('last_message_at').notNull().defaultNow(),
    resolvedAt: timestamptz('resolved_at'),
    snoozedUntil: timestamptz('snoozed_until'),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    updatedAt: timestamptz('updated_at').notNull().defaultNow(),
  },
  (t) => ({
    idxTenantStatusLastMsg: index('idx_conv_tenant_status_lastmsg').on(t.tenantId, t.status, t.lastMessageAt),
    idxAssignee: index('idx_conv_assignee').on(t.tenantId, t.assigneeId, t.status),
  }),
);

export const messages = pgTable(
  'messages',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    conversationId: uuid('conversation_id').notNull().references(() => conversations.id, { onDelete: 'cascade' }),
    seq: bigint('seq', { mode: 'number' }).notNull(),
    direction: text('direction').notNull(),
    senderType: text('sender_type').notNull(),
    senderId: uuid('sender_id'),
    contentType: text('content_type').notNull(),
    content: jsonb('content').notNull(),
    lineMessageId: text('line_message_id'),
    replyToken: text('reply_token'),
    replyTokenExpiresAt: timestamptz('reply_token_expires_at'),
    clientMessageId: text('client_message_id'),
    status: text('status').notNull().default('sent'),
    failureReason: text('failure_reason'),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    sentAt: timestamptz('sent_at'),
    deliveredAt: timestamptz('delivered_at'),
    readAt: timestamptz('read_at'),
  },
  (t) => ({
    uniqConvSeq: uniqueIndex('messages_conv_seq_uniq').on(t.conversationId, t.seq),
    uniqConvClientMsg: uniqueIndex('messages_conv_client_msg_uniq').on(t.conversationId, t.clientMessageId),
    idxMsgConvSeq: index('idx_msg_conv_seq').on(t.conversationId, t.seq),
    idxMsgTenantCreated: index('idx_msg_tenant_created').on(t.tenantId, t.createdAt),
  }),
);

export const messageAttachments = pgTable(
  'message_attachments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    messageId: uuid('message_id').notNull().references(() => messages.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    mimeType: text('mime_type'),
    sizeBytes: bigint('size_bytes', { mode: 'number' }),
    sha256: text('sha256'),
    r2Key: text('r2_key').notNull(),
    width: bigint('width', { mode: 'number' }),
    height: bigint('height', { mode: 'number' }),
    durationMs: bigint('duration_ms', { mode: 'number' }),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (t) => ({
    idxAttachMessage: index('idx_attach_message').on(t.messageId),
  }),
);

export const inboundEvents = pgTable(
  'inbound_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }),
    channelId: uuid('channel_id').references(() => channels.id, { onDelete: 'cascade' }),
    lineWebhookEventId: text('line_webhook_event_id'),
    eventType: text('event_type').notNull(),
    rawPayload: jsonb('raw_payload').notNull(),
    signature: text('signature').notNull(),
    signatureValid: boolean('signature_valid').notNull(),
    receivedAt: timestamptz('received_at').notNull().defaultNow(),
    processedAt: timestamptz('processed_at'),
    processingError: text('processing_error'),
  },
  (t) => ({
    uniqChannelEventId: uniqueIndex('inbound_events_channel_event_id_uniq').on(t.channelId, t.lineWebhookEventId),
    idxUnprocessed: index('idx_inbound_unprocessed').on(t.receivedAt),
  }),
);

export const invitations = pgTable(
  'invitations',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    email: citext('email').notNull(),
    role: text('role').notNull().default('agent'),
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamptz('expires_at').notNull(),
    usedAt: timestamptz('used_at'),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
  },
  (t) => ({
    uniqToken: uniqueIndex('invitations_token_hash_uniq').on(t.tokenHash),
    idxTenantEmail: index('idx_invitations_tenant_email').on(t.tenantId, t.email),
  }),
);

export const auditEvents = pgTable('audit_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
  actorUserId: uuid('actor_user_id').references(() => users.id),
  actorKind: text('actor_kind').notNull(),
  action: text('action').notNull(),
  resource: text('resource').notNull(),
  metadata: jsonb('metadata'),
  ip: inet('ip'),
  userAgent: text('user_agent'),
  occurredAt: timestamptz('occurred_at').notNull().defaultNow(),
});

export const pdpaJobs = pgTable(
  'pdpa_jobs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id').notNull().references(() => tenants.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(), // 'export' | 'erasure'
    status: text('status').notNull().default('queued'), // 'queued' | 'running' | 'ready' | 'failed'
    metadata: jsonb('metadata').notNull().default({}),
    downloadUrl: text('download_url'),
    createdAt: timestamptz('created_at').notNull().defaultNow(),
    completedAt: timestamptz('completed_at'),
  },
  (t) => ({
    idxTenantKindStatus: index('idx_pdpa_jobs_tenant_kind_status').on(t.tenantId, t.kind, t.status),
  }),
);
