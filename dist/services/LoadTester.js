"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.LoadTester = void 0;
const axios_1 = __importDefault(require("axios"));
const db_1 = __importDefault(require("../config/db"));
const p_limit_1 = __importDefault(require("p-limit"));
class LoadTester {
    constructor(config) {
        this.config = config;
    }
    async run() {
        const { id, url, method, request_count, concurrency, headers, payload } = this.config;
        // Update status to RUNNING
        await db_1.default.query('UPDATE load_tests SET status = $1, started_at = NOW() WHERE id = $2', ['RUNNING', id]);
        const limit = (0, p_limit_1.default)(concurrency);
        const results = [];
        const promises = [];
        const startTime = Date.now();
        for (let i = 0; i < request_count; i++) {
            promises.push(limit(async () => {
                const start = Date.now();
                try {
                    const response = await (0, axios_1.default)({
                        url,
                        method,
                        headers,
                        data: payload,
                        validateStatus: () => true, // Treat all status codes as "resolved" requests
                        timeout: 30000 // 30s timeout per request
                    });
                    const duration = Date.now() - start;
                    results.push({
                        success: response.status < 500, // Or logic based on requirement
                        status: response.status,
                        duration
                    });
                }
                catch (error) {
                    const duration = Date.now() - start;
                    results.push({
                        success: false,
                        duration,
                        error: error.message
                    });
                }
            }));
        }
        try {
            await Promise.all(promises);
            const totalDuration = Date.now() - startTime;
            await this.saveResults(results, totalDuration);
        }
        catch (err) {
            console.error('Test execution failed completely', err);
            await db_1.default.query('UPDATE load_tests SET status = $1 WHERE id = $2', ['FAILED', id]);
        }
    }
    async saveResults(results, totalDuration) {
        const totalRequests = results.length;
        const successCount = results.filter(r => r.success).length;
        const errorCount = totalRequests - successCount;
        const durations = results.map(r => r.duration).sort((a, b) => a - b);
        const sumLatency = durations.reduce((a, b) => a + b, 0);
        const avgLatency = totalRequests > 0 ? sumLatency / totalRequests : 0;
        const minLatency = durations[0] || 0;
        const maxLatency = durations[durations.length - 1] || 0;
        const p50 = this.getPercentile(durations, 50);
        const p90 = this.getPercentile(durations, 90);
        const throughput = totalRequests / (totalDuration / 1000);
        const errorRate = totalRequests > 0 ? errorCount / totalRequests : 0;
        const client = await db_1.default.connect();
        try {
            await client.query('BEGIN');
            await client.query(`INSERT INTO test_results 
              (test_id, total_requests, success_count, error_count, total_duration_ms, avg_latency_ms, p50_latency_ms, p90_latency_ms, min_latency_ms, max_latency_ms, throughput_rps, error_rate)
              VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`, [this.config.id, totalRequests, successCount, errorCount, totalDuration, avgLatency, p50, p90, minLatency, maxLatency, throughput, errorRate]);
            await client.query('UPDATE load_tests SET status = $1, completed_at = NOW() WHERE id = $2', ['COMPLETED', this.config.id]);
            await client.query('COMMIT');
        }
        catch (err) {
            await client.query('ROLLBACK');
            console.error('Failed to save metrics', err);
            await db_1.default.query('UPDATE load_tests SET status = $1 WHERE id = $2', ['FAILED', this.config.id]);
        }
        finally {
            client.release();
        }
    }
    getPercentile(sortedData, percentile) {
        if (sortedData.length === 0)
            return 0;
        const index = Math.ceil((percentile / 100) * sortedData.length) - 1;
        return sortedData[Math.max(0, index)];
    }
}
exports.LoadTester = LoadTester;
