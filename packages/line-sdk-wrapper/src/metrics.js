"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.createMetrics = createMetrics;
const prom = __importStar(require("prom-client"));
function createMetrics(registry) {
    const reg = registry ?? prom.register;
    return {
        callDuration: new prom.Histogram({
            name: 'line_api_call_duration_seconds',
            help: 'LINE API call duration in seconds',
            labelNames: ['op', 'result'],
            buckets: [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
            registers: [reg],
        }),
        callTotal: new prom.Counter({
            name: 'line_api_call_total',
            help: 'Total LINE API calls',
            labelNames: ['op', 'result'],
            registers: [reg],
        }),
    };
}
//# sourceMappingURL=metrics.js.map