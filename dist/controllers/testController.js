"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.listTests = exports.getTest = exports.createTest = void 0;
const db_1 = __importDefault(require("../config/db"));
const LoadTester_1 = require("../services/LoadTester");
const uuid_1 = require("uuid");
const createTest = async (req, res) => {
    try {
        const { url, method, request_count, concurrency, headers, payload } = req.body;
        // Basic validation
        if (!url || !method || !request_count || !concurrency) {
            return res.status(400).json({ error: 'Missing required fields' });
        }
        const id = (0, uuid_1.v4)();
        const client = await db_1.default.connect();
        try {
            await client.query(`INSERT INTO load_tests (id, url, method, request_count, concurrency, headers, payload)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`, [id, url, method, request_count, concurrency, headers || {}, payload || {}]);
        }
        finally {
            client.release();
        }
        // Start test asynchronously
        // In a real system, this would go to a job queue.
        // For this assignment, we run it in background (fire and forget from API perspective)
        // Concurrency control for *running tests* isn't implemented here, but we could use a global semaphore.
        const tester = new LoadTester_1.LoadTester({ id, url, method, request_count, concurrency, headers, payload });
        tester.run().catch(err => console.error(`Test ${id} failed to launch`, err));
        res.status(201).json({ id, message: 'Load test submitted' });
    }
    catch (error) {
        console.error('Create test error', error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
};
exports.createTest = createTest;
const getTest = async (req, res) => {
    try {
        const { id } = req.params;
        const testResult = await db_1.default.query('SELECT * FROM load_tests WHERE id = $1', [id]);
        if (testResult.rows.length === 0) {
            return res.status(404).json({ error: 'Test not found' });
        }
        const test = testResult.rows[0];
        let result = null;
        if (test.status === 'COMPLETED') {
            const metricsResult = await db_1.default.query('SELECT * FROM test_results WHERE test_id = $1', [id]);
            if (metricsResult.rows.length > 0) {
                result = metricsResult.rows[0];
            }
        }
        res.json({ ...test, result });
    }
    catch (error) {
        res.status(500).json({ error: 'Internal Server Error' });
    }
};
exports.getTest = getTest;
const listTests = async (req, res) => {
    try {
        // Basic filtering
        const { method, status, min_throughput, max_error_rate } = req.query;
        let query = 'SELECT t.*, r.throughput_rps, r.error_rate FROM load_tests t LEFT JOIN test_results r ON t.id = r.test_id WHERE 1=1';
        const params = [];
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
        const result = await db_1.default.query(query, params);
        res.json(result.rows);
    }
    catch (error) {
        res.status(500).json({ error: 'Internal Server Error' });
    }
};
exports.listTests = listTests;
