import * as prom from 'prom-client';

export interface LineMetrics {
  callDuration: prom.Histogram;
  callTotal: prom.Counter;
}

export function createMetrics(registry?: prom.Registry): LineMetrics {
  const reg = registry ?? prom.register;
  return {
    callDuration: new prom.Histogram({
      name: 'line_api_call_duration_seconds',
      help: 'LINE API call duration in seconds',
      labelNames: ['op', 'result'] as const,
      buckets: [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
      registers: [reg],
    }),
    callTotal: new prom.Counter({
      name: 'line_api_call_total',
      help: 'Total LINE API calls',
      labelNames: ['op', 'result'] as const,
      registers: [reg],
    }),
  };
}
