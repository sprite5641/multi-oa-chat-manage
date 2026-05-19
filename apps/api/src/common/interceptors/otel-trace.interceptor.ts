import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { trace } from '@opentelemetry/api';

@Injectable()
export class OtelTraceInterceptor implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const tracer = trace.getTracer('nestjs');
    const handlerName = ctx.getHandler().name;
    const className = ctx.getClass().name;

    const span = tracer.startSpan(`${className}.${handlerName}`);
    return new Observable((subscriber) => {
      next.handle().subscribe({
        next: (value) => subscriber.next(value),
        error: (err: unknown) => {
          span.recordException(err as Error);
          span.end();
          subscriber.error(err);
        },
        complete: () => {
          span.end();
          subscriber.complete();
        },
      });
    });
  }
}
