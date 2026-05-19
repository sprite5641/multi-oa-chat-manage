import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  Optional,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import type { FastifyRequest } from 'fastify';
import type { Session as SecureSession } from '@fastify/secure-session';
import type { SessionUser } from '@oa-chat-center/shared-types';
import { AuditService } from '../../audit/audit.service';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

const PERSONAL_DATA_PATTERNS = [
  /^\/api\/v1\/conversations(\/|$)/,
  /^\/api\/v1\/contacts(\/|$)/,
  /^\/api\/v1\/messages(\/|$)/,
];

const AUDIT_EXCLUDED_PATHS = [
  /^\/healthz/,
  /^\/readyz/,
  /^\/metrics/,
  /^\/webhooks\//,
];

function shouldAudit(method: string, url: string): boolean {
  if (AUDIT_EXCLUDED_PATHS.some((re) => re.test(url))) return false;
  if (MUTATING_METHODS.has(method)) return true;
  if (method === 'GET' && PERSONAL_DATA_PATTERNS.some((re) => re.test(url))) return true;
  return false;
}

function sanitizeMetadata(
  method: string,
  body: unknown,
): Record<string, unknown> | null {
  if (!MUTATING_METHODS.has(method) || body == null || typeof body !== 'object') return null;

  const safe: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
    if (['password', 'token', 'secret', 'totpSecret'].includes(k)) continue;
    if (k === 'content' && typeof v === 'string') {
      safe['content_type'] = 'text';
      safe['content_length'] = v.length;
      safe['content_preview'] = v.slice(0, 64);
      continue;
    }
    safe[k] = v;
  }
  return safe;
}

function resourceFromUrl(url: string): string {
  // Strip query string and normalize trailing slashes
  return url.split('?')[0]?.replace(/\/$/, '') ?? url;
}

function actionFromContext(method: string, url: string): string {
  // e.g. POST /api/v1/conversations/:id/assign → conversations.assign
  const path = url.split('?')[0] ?? '';
  const segments = path.replace(/^\/api\/v1\//, '').split('/');
  const resource = segments[0] ?? 'unknown';
  const subAction = segments[2]; // e.g. "assign", "resolve"

  if (method === 'GET') return `${resource}.read`;
  if (method === 'POST' && subAction) return `${resource}.${subAction}`;
  if (method === 'POST') return `${resource}.create`;
  if (method === 'PATCH') return `${resource}.update`;
  if (method === 'PUT') return `${resource}.replace`;
  if (method === 'DELETE') return `${resource}.delete`;
  return `${resource}.${method.toLowerCase()}`;
}

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(@Optional() private readonly auditService: AuditService | null) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (!this.auditService) return next.handle();

    const req = ctx.switchToHttp().getRequest<
      FastifyRequest & { session?: SecureSession }
    >();

    const method = req.method;
    const url = req.url;

    if (!shouldAudit(method, url)) return next.handle();

    const session = req.session;
    const user = session?.get('user') as SessionUser | undefined;
    const tenantId = session?.get('activeTenantId') as string | undefined;

    // Skip audit for unauthenticated requests — no tenant context to log against
    if (!tenantId || !user) return next.handle();

    const ip = req.ip ?? null;
    const userAgent = req.headers['user-agent'] ?? null;

    return next.handle().pipe(
      tap({
        next: () => {
          void this.auditService!.log({
            tenantId,
            actorUserId: user.id,
            actorKind: 'user',
            action: actionFromContext(method, url),
            resource: resourceFromUrl(url),
            metadata: sanitizeMetadata(method, req.body),
            ip,
            userAgent,
          });
        },
      }),
    );
  }
}
