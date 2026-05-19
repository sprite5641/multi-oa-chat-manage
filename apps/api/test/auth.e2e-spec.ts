import { Test, TestingModule } from '@nestjs/testing';
import { NestFastifyApplication, FastifyAdapter } from '@nestjs/platform-fastify';
import { AppModule } from '../src/app.module';
import fastifySecureSession from '@fastify/secure-session';

// These e2e tests require a live Postgres + Redis (from docker-compose).
// They will pass once task #2 (migrations) is complete.
// Run with: pnpm --filter @oa-chat-center/api test:e2e

describe('AuthController (e2e)', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );

    await app.register(fastifySecureSession as any, {
      secret: process.env['SESSION_SECRET'] ?? 'test_session_secret_at_least_32_chars_long',
      salt: 'test-salt-1234ab',
      cookie: { path: '/', httpOnly: true, secure: false },
    });

    app.setGlobalPrefix('api/v1', {
      exclude: ['/healthz', '/readyz', '/metrics', '/webhooks/(.*)'],
    });

    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /healthz returns 200', async () => {
    const response = await app
      .getHttpAdapter()
      .getInstance()
      .inject({ method: 'GET', url: '/healthz' });
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toMatchObject({ status: 'ok' });
  });

  it('POST /api/v1/auth/login returns 401 for bad creds', async () => {
    const response = await app
      .getHttpAdapter()
      .getInstance()
      .inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        headers: { 'content-type': 'application/json' },
        payload: JSON.stringify({ email: 'nobody@example.com', password: 'wrong1234' }),
      });
    expect(response.statusCode).toBe(401);
  });

  it('POST /api/v1/auth/signup → login → GET /api/v1/auth/me → logout flow', async () => {
    const email = `e2e_${Date.now()}@example.com`;
    const password = 'TestPass1234!';

    // Signup
    const signupResp = await app
      .getHttpAdapter()
      .getInstance()
      .inject({
        method: 'POST',
        url: '/api/v1/auth/signup',
        headers: { 'content-type': 'application/json' },
        payload: JSON.stringify({ email, password, displayName: 'E2E User' }),
      });
    expect(signupResp.statusCode).toBe(201);
    const cookie = signupResp.headers['set-cookie'] as string;
    expect(cookie).toBeTruthy();

    // Get /me with session
    const meResp = await app
      .getHttpAdapter()
      .getInstance()
      .inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        headers: { cookie },
      });
    expect(meResp.statusCode).toBe(200);
    const me = JSON.parse(meResp.body) as { email: string };
    expect(me.email).toBe(email);

    // Logout
    const logoutResp = await app
      .getHttpAdapter()
      .getInstance()
      .inject({
        method: 'POST',
        url: '/api/v1/auth/logout',
        headers: { cookie },
      });
    expect(logoutResp.statusCode).toBe(200);

    // /me after logout should return 401
    const me2Resp = await app
      .getHttpAdapter()
      .getInstance()
      .inject({ method: 'GET', url: '/api/v1/auth/me' });
    expect(me2Resp.statusCode).toBe(401);
  });
});
