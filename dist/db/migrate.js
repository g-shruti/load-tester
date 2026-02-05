"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const fs_1 = __importDefault(require("fs"));
const path_1 = __importDefault(require("path"));
const db_1 = __importDefault(require("../config/db"));
const migrate = async () => {
    const client = await db_1.default.connect();
    try {
        const schemaSql = fs_1.default.readFileSync(path_1.default.join(__dirname, 'schema.sql'), 'utf8');
        await client.query('BEGIN');
        await client.query(schemaSql);
        await client.query('COMMIT');
        console.log('Migration completed successfully');
    }
    catch (err) {
        await client.query('ROLLBACK');
        console.error('Migration failed', err);
        process.exit(1);
    }
    finally {
        client.release();
        await db_1.default.end();
    }
};
migrate();
