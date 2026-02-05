import { Request, Response } from 'express';
import pool from '../config/db';
import { LoadTester } from '../services/LoadTester';
import { v4 as uuidv4 } from 'uuid';

export const createTest = async (req: Request, res: Response) => {
    try {
        const { url, method, request_count, concurrency, headers, payload } = req.body;

        // Basic validation
        if (!url || !method || !request_count || !concurrency) {
            return res.status(400).json({ error: 'Missing required fields' });
        }

        const id = uuidv4();

        const client = await pool.connect();
        try {
            await client.query(
                `INSERT INTO load_tests (id, url, method, request_count, concurrency, headers, payload)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
                [id, url, method, request_count, concurrency, headers || {}, payload || {}]
            );
        } finally {
            client.release();
        }

        // Start test asynchronously
        // In a real system, this would go to a job queue.
        // For this assignment, we run it in background (fire and forget from API perspective)
        // Concurrency control for *running tests* isn't implemented here, but we could use a global semaphore.
        const tester = new LoadTester({ id, url, method, request_count, concurrency, headers, payload });
        tester.run().catch(err => console.error(`Test ${id} failed to launch`, err));

        res.status(201).json({ id, message: 'Load test submitted' });
    } catch (error) {
        console.error('Create test error', error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
};

export const getTest = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const testResult = await pool.query('SELECT * FROM load_tests WHERE id = $1', [id]);

        if (testResult.rows.length === 0) {
            return res.status(404).json({ error: 'Test not found' });
        }

        const test = testResult.rows[0];
        let result = null;

        if (test.status === 'COMPLETED') {
            const metricsResult = await pool.query('SELECT * FROM test_results WHERE test_id = $1', [id]);
            if (metricsResult.rows.length > 0) {
                result = metricsResult.rows[0];
            }
        }

        res.json({ ...test, result });
    } catch (error) {
        res.status(500).json({ error: 'Internal Server Error' });
    }
};

export const listTests = async (req: Request, res: Response) => {
    try {
        // Basic filtering
        const { method, status, min_throughput, max_error_rate } = req.query as any;

        let query = 'SELECT t.*, r.throughput_rps, r.error_rate FROM load_tests t LEFT JOIN test_results r ON t.id = r.test_id WHERE 1=1';
        const params: any[] = [];
        let paramIdx = 1;

        if (method) {
            query += ` AND t.method = $${paramIdx++}`;
            params.push(method);
        }
        if (status) {
            query += ` AND t.status = $${paramIdx++}`;
            params.push(status);
        }
        if (min_throughput) {
            query += ` AND r.throughput_rps >= $${paramIdx++}`;
            params.push(Number(min_throughput));
        }
        if (max_error_rate) { // "throughput in a specific range", user example: "error rate > 30%"? Prompt says "Error rate in a specific range".
            // Let's support generic filtering
            // User example: "error rate > 30%" -> min_error_rate?
            // Prompt: "Filters expected: HTTP method, URL, Error rate in a specific range... Throughput in a specific range"
        }

        // Implementing specific range filters requested
        if (req.query.min_error_rate) {
            query += ` AND r.error_rate >= $${paramIdx++}`;
            params.push(Number(req.query.min_error_rate));
        }
        if (req.query.max_error_rate) {
            query += ` AND r.error_rate <= $${paramIdx++}`;
            params.push(Number(req.query.max_error_rate));
        }

        query += ' ORDER BY t.created_at DESC LIMIT 100';

        const result = await pool.query(query, params);
        res.json(result.rows);
    } catch (error) {
        res.status(500).json({ error: 'Internal Server Error' });
    }
};
