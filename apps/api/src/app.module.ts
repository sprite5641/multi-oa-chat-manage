import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { LoggerModule } from 'nestjs-pino';
import { BullModule } from '@nestjs/bullmq';
import { ScheduleModule } from '@nestjs/schedule';
import { envConfig } from './config/env.config';
import { DatabaseModule } from './infra/database/database.module';
import { RedisModule } from './infra/redis/redis.module';
import { KmsModule } from './infra/kms/kms.module';
import { R2Module } from './infra/r2/r2.module';
import { HealthModule } from './health/health.module';
import { AuthModule } from './auth/auth.module';
import { TenantsModule } from './tenants/tenants.module';
import { ChannelsModule } from './channels/channels.module';
import { WebhooksModule } from './webhooks/webhooks.module';
import { MessagesModule } from './messages/messages.module';
import { AttachmentsModule } from './attachments/attachments.module';
import { WorkersModule } from './workers/workers.module';
import { RealtimeModule } from './realtime/realtime.module';
import { ConversationsModule } from './conversations/conversations.module';
import { ContactsModule } from './contacts/contacts.module';
import { AuditModule } from './audit/audit.module';
import { PdpaModule } from './pdpa/pdpa.module';
import { QuickRepliesModule } from './quick-replies/quick-replies.module';
import { NotesModule } from './notes/notes.module';
import { AutoTagsModule } from './auto-tags/auto-tags.module';
import { ReportsModule } from './reports/reports.module';
import { BroadcastsModule } from './broadcasts/broadcasts.module';
import { AutoRepliesModule } from './auto-replies/auto-replies.module';
import { SegmentsModule } from './segments/segments.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: envConfig,
    }),

    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env['NODE_ENV'] === 'production' ? 'info' : 'debug',
        redact: {
          paths: [
            'req.headers.cookie',
            'req.headers.authorization',
            '*.password',
            '*.password_hash',
            '*.token',
            '*.secret',
            '*.message.content',
          ],
          censor: '[REDACTED]',
        },
        ...(process.env['NODE_ENV'] === 'development'
          ? { transport: { target: 'pino-pretty', options: { colorize: true } } }
          : {}),
      },
    }),

    BullModule.forRootAsync({
      useFactory: () => ({
        connection: {
          url: process.env['REDIS_URL']!,
        },
      }),
    }),

    ScheduleModule.forRoot(),

    DatabaseModule,
    RedisModule,
    KmsModule,
    R2Module,
    HealthModule,
    AuthModule,
    TenantsModule,
    ChannelsModule,
    WebhooksModule,
    MessagesModule,
    AttachmentsModule,
    WorkersModule,
    RealtimeModule,
    ConversationsModule,
    ContactsModule,
    AuditModule,
    PdpaModule,
    QuickRepliesModule,
    NotesModule,
    AutoTagsModule,
    ReportsModule,
    BroadcastsModule,
    AutoRepliesModule,
    SegmentsModule,
  ],
})
export class AppModule {}
