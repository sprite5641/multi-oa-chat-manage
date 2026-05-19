import * as prom from 'prom-client';
export interface LineMetrics {
    callDuration: prom.Histogram;
    callTotal: prom.Counter;
}
export declare function createMetrics(registry?: prom.Registry): LineMetrics;
//# sourceMappingURL=metrics.d.ts.map