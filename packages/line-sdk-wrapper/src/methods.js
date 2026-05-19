"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LineMethods = void 0;
const retry_1 = require("./retry");
class LineMethods {
    getClient;
    getBlobClient;
    metrics;
    constructor(getClient, getBlobClient, metrics) {
        this.getClient = getClient;
        this.getBlobClient = getBlobClient;
        this.metrics = metrics;
    }
    async call(op, fn) {
        const end = this.metrics.callDuration.startTimer({ op });
        try {
            const client = await this.getClient();
            const result = await (0, retry_1.withRetry)(() => fn(client));
            end({ result: 'success' });
            this.metrics.callTotal.inc({ op, result: 'success' });
            return result;
        }
        catch (err) {
            end({ result: 'error' });
            this.metrics.callTotal.inc({ op, result: 'error' });
            throw err;
        }
    }
    async replyMessage(replyToken, messages) {
        return this.call('replyMessage', (c) => c.replyMessage({ replyToken, messages }));
    }
    async pushMessage(to, messages) {
        return this.call('pushMessage', (c) => c.pushMessage({ to, messages }));
    }
    async multicast(to, messages) {
        return this.call('multicast', (c) => c.multicast({ to, messages }));
    }
    async broadcast(messages) {
        return this.call('broadcast', (c) => c.broadcast({ messages }));
    }
    async narrowcast(request) {
        return this.call('narrowcast', (c) => c.narrowcast(request));
    }
    async getMessageContent(messageId) {
        const end = this.metrics.callDuration.startTimer({ op: 'getMessageContent' });
        try {
            const blobClient = await this.getBlobClient();
            const result = await (0, retry_1.withRetry)(() => blobClient.getMessageContent(messageId));
            end({ result: 'success' });
            this.metrics.callTotal.inc({ op: 'getMessageContent', result: 'success' });
            return result;
        }
        catch (err) {
            end({ result: 'error' });
            this.metrics.callTotal.inc({ op: 'getMessageContent', result: 'error' });
            throw err;
        }
    }
    async getProfile(userId) {
        return this.call('getProfile', (c) => c.getProfile(userId));
    }
    async getGroupMemberProfile(groupId, userId) {
        return this.call('getGroupMemberProfile', (c) => c.getGroupMemberProfile(groupId, userId));
    }
    async setRichMenu(richMenuId, userId) {
        return this.call('setRichMenu', (c) => c.linkRichMenuIdToUser(userId, richMenuId));
    }
    async setDefaultRichMenu(richMenuId) {
        return this.call('setDefaultRichMenu', (c) => c.setDefaultRichMenu(richMenuId));
    }
}
exports.LineMethods = LineMethods;
//# sourceMappingURL=methods.js.map