import {
  Controller,
  Post,
  Param,
  Req,
  Headers,
  HttpCode,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import type { FastifyRequest } from 'fastify';
import { ChannelsService } from '../channels/channels.service';
import { LineTokenService } from '../channels/line-token.service';
import { InboundEventsRepository } from './inbound-events.repository';
import { injectTraceContext } from '../infra/otel-propagation';

interface LineWebhookEvent {
  webhookEventId?: string;
  type: string;
  [key: string]: unknown;
}

interface LineWebhookBody {
  events?: LineWebhookEvent[];
  [key: string]: unknown;
}

@Controller('webhooks/line')
export class WebhooksController {
  private readonly logger = new Logger(WebhooksController.name);

  constructor(
    private readonly channels: ChannelsService,
    private readonly lineToken: LineTokenService,
    private readonly inboundEvents: InboundEventsRepository,
    @InjectQueue('ingest.webhook.line') private readonly ingestQueue: Queue,
  ) {}

  @Post(':hash')
  @HttpCode(HttpStatus.OK)
  async receive(
    @Param('hash') hash: string,
    @Req() req: FastifyRequest & { rawBody?: Buffer },
    @Headers('x-line-signature') signature: string,
  ): Promise<void> {
    const channel = await this.channels.findByWebhookHashCached(hash);
    // Always 200 — never reveal whether hash exists
    if (!channel) return;

    const rawBody = req.rawBody;
    if (!rawBody) return;

    const lineClient = this.lineToken.getClientForChannel(channel);
    const signatureValid = lineClient.verifySignature(rawBody, signature ?? '');

    let body: LineWebhookBody;
    try {
      body = JSON.parse(rawBody.toString('utf8')) as LineWebhookBody;
    } catch {
      this.logger.warn(`Failed to parse webhook body for hash ${hash}`);
      return;
    }

    const events = body.events ?? [];

    await Promise.all(events.map(async (event) => {
      try {
        const result = await this.inboundEvents.insertIfAbsent({
          tenantId: channel.tenantId,
          channelId: channel.id,
          lineWebhookEventId: event.webhookEventId ?? null,
          eventType: event.type,
          rawPayload: event,
          signature: signature ?? '',
          signatureValid,
        });

        if (result.inserted && signatureValid && event.webhookEventId) {
          await this.ingestQueue.add(
            'event',
            { eventId: result.id, traceContext: injectTraceContext() },
            {
              jobId: event.webhookEventId,
              removeOnComplete: true,
              attempts: 5,
              backoff: { type: 'exponential', delay: 1000 },
            },
          );
        }
      } catch (err) {
        this.logger.error(`Failed to process webhook event ${event.webhookEventId}`, err);
      }
    }));
  }
}
