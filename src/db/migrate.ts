import fs from 'fs';
import path from 'path';
import pool from '../config/db';

const migrate = async () => {
    const client = await pool.connect();
    try {
        const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
        await client.query('BEGIN');
        await client.query(schemaSql);
        await client.query('COMMIT');
        console.log('Migration completed successfully');
    } catch (err) {
        await client.query('ROLLBACK');
        console.error('Migration failed', err);
        process.exit(1);
    } finally {
        client.release();
        await pool.end();
    }
};

migrate();
