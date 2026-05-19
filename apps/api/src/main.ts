import './infra/otel'; // OTel must init before anything else

import { NestFactory } from '@nestjs/core';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Logger } from 'nestjs-pino';
import fastifyHelmet from '@fastify/helmet';
import fastifySecureSession from '@fastify/secure-session';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({ logger: false }),
    { bufferLogs: true, rawBody: true },
  );

  // Use nestjs-pino as the app logger
  app.useLogger(app.get(Logger));

  // Security headers
  await app.register(fastifyHelmet as any, {
    contentSecurityPolicy: false, // CSP is handled by Cloudflare WAF
  });

  // Cookie-based session
  await app.register(fastifySecureSession as any, {
    secret: process.env['SESSION_SECRET']!,
    salt: process.env['SESSION_SALT'] ?? 'oa-chat-center',
    cookie: {
      path: '/',
      httpOnly: true,
      secure: process.env['NODE_ENV'] === 'production',
      sameSite: 'lax',
    },
  });

  // CORS for Nuxt frontend
  app.enableCors({
    origin: process.env['NUXT_ORIGIN'] ?? 'http://localhost:3001',
    credentials: true,
  });

  // Global prefix
  app.setGlobalPrefix('api/v1', {
    exclude: ['/healthz', '/readyz', '/metrics', '/webhooks/(.*)'],
  });

  const port = parseInt(process.env['PORT'] ?? '3000', 10);
  await app.listen(port, '0.0.0.0');
}

void bootstrap();
