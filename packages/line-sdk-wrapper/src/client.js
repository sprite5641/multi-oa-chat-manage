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
exports.LineClient = void 0;
const line = __importStar(require("@line/bot-sdk"));
const token_1 = require("./token");
const signature_1 = require("./signature");
const metrics_1 = require("./metrics");
const methods_1 = require("./methods");
function isAssertionSource(src) {
    return 'assertionSigningKey' in src;
}
class LineClient {
    channelSecret;
    channelId;
    tokenSource;
    metrics;
    methods;
    constructor(opts) {
        this.channelId = opts.channelId;
        this.channelSecret = opts.channelSecret;
        this.tokenSource = opts.tokenSource;
        this.metrics = (0, metrics_1.createMetrics)(opts.metricsRegistry);
        const getToken = async () => {
            if (isAssertionSource(this.tokenSource)) {
                return (0, token_1.mintAccessToken)(this.tokenSource.channelId, this.tokenSource.assertionSigningKey);
            }
            return this.tokenSource.staticToken;
        };
        const getClient = async () => {
            const token = await getToken();
            return new line.messagingApi.MessagingApiClient({ channelAccessToken: token });
        };
        const getBlobClient = async () => {
            const token = await getToken();
            return new line.messagingApi.MessagingApiBlobClient({ channelAccessToken: token });
        };
        this.methods = new methods_1.LineMethods(getClient, getBlobClient, this.metrics);
    }
    verifySignature(rawBody, signature) {
        return (0, signature_1.verifySignature)(this.channelSecret, rawBody, signature);
    }
    replyMessage(...args) { return this.methods.replyMessage(...args); }
    pushMessage(...args) { return this.methods.pushMessage(...args); }
    multicast(...args) { return this.methods.multicast(...args); }
    broadcast(...args) { return this.methods.broadcast(...args); }
    narrowcast(...args) { return this.methods.narrowcast(...args); }
    getMessageContent(...args) { return this.methods.getMessageContent(...args); }
    getProfile(...args) { return this.methods.getProfile(...args); }
    getGroupMemberProfile(...args) { return this.methods.getGroupMemberProfile(...args); }
    setRichMenu(...args) { return this.methods.setRichMenu(...args); }
    setDefaultRichMenu(...args) { return this.methods.setDefaultRichMenu(...args); }
}
exports.LineClient = LineClient;
//# sourceMappingURL=client.js.map