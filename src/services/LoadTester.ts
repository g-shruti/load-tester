import axios, { AxiosRequestConfig, Method } from 'axios';
import pool from '../config/db';
import pLimit from 'p-limit';

interface TestConfig {
    id: string;
    url: string;
    method: Method;
    request_count: number;
    concurrency: number;
    headers?: any;
    payload?: any;
}

interface RequestResult {
    success: boolean;
    status?: number;
    duration: number;
    error?: string;
}

export class LoadTester {
    private config: TestConfig;

    constructor(config: TestConfig) {
        this.config = config;
    }

    async run(): Promise<void> {
        const { id, url, method, request_count, concurrency, headers, payload } = this.config;

        // Update status to RUNNING
        await pool.query('UPDATE load_tests SET status = $1, started_at = NOW() WHERE id = $2', ['RUNNING', id]);

        const limit = pLimit(concurrency);
        const results: RequestResult[] = [];
        const promises: Promise<void>[] = [];

        const startTime = Date.now();

        for (let i = 0; i < request_count; i++) {
            promises.push(limit(async () => {
                const start = Date.now();
                try {
                    const response = await axios({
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
                } catch (error: any) {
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
        } catch (err) {
            console.error('Test execution failed completely', err);
            await pool.query('UPDATE load_tests SET status = $1 WHERE id = $2', ['FAILED', id]);
        }
    }

    private async saveResults(results: RequestResult[], totalDuration: number) {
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

        const client = await pool.connect();
        try {
            await client.query('BEGIN');

            await client.query(
                `INSERT INTO test_results 
              (test_id, total_requests, success_count, error_count, total_duration_ms, avg_latency_ms, p50_latency_ms, p90_latency_ms, min_latency_ms, max_latency_ms, throughput_rps, error_rate)
              VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
                [this.config.id, totalRequests, successCount, errorCount, totalDuration, avgLatency, p50, p90, minLatency, maxLatency, throughput, errorRate]
            );

            await client.query('UPDATE load_tests SET status = $1, completed_at = NOW() WHERE id = $2', ['COMPLETED', this.config.id]);

            await client.query('COMMIT');
        } catch (err) {
            await client.query('ROLLBACK');
            console.error('Failed to save metrics', err);
            await pool.query('UPDATE load_tests SET status = $1 WHERE id = $2', ['FAILED', this.config.id]);
        } finally {
            client.release();
        }
    }

    private getPercentile(sortedData: number[], percentile: number): number {
        if (sortedData.length === 0) return 0;
        const index = Math.ceil((percentile / 100) * sortedData.length) - 1;
        return sortedData[Math.max(0, index)];
    }
}
