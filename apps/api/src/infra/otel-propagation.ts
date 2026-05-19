import { context, propagation, trace, type Context } from '@opentelemetry/api';

export interface OtelCarrier {
  traceContext?: Record<string, string>;
}

/**
 * Serializes the current active OTel span context into a plain object
 * suitable for storing in a BullMQ job's data payload.
 */
export function injectTraceContext(): Record<string, string> {
  const carrier: Record<string, string> = {};
  propagation.inject(context.active(), carrier);
  return carrier;
}

/**
 * Restores an OTel context from a serialized carrier (stored in job data)
 * and returns it so the worker can attach to the original trace.
 */
export function extractTraceContext(carrier: Record<string, string>): Context {
  return propagation.extract(context.active(), carrier);
}

/**
 * Runs fn() inside the restored trace context from job data.
 * Creates a child span named spanName under the original webhook trace.
 */
export async function withJobTraceContext<T>(
  carrier: Record<string, string> | undefined,
  spanName: string,
  fn: () => Promise<T>,
): Promise<T> {
  if (!carrier || Object.keys(carrier).length === 0) {
    return fn();
  }

  const parentCtx = extractTraceContext(carrier);
  const tracer = trace.getTracer('oa-chat-center-workers');

  return context.with(parentCtx, () =>
    tracer.startActiveSpan(spanName, async (span) => {
      try {
        return await fn();
      } catch (err) {
        span.recordException(err as Error);
        throw err;
      } finally {
        span.end();
      }
    }),
  );
}
