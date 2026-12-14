import { readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { config } from './config.js';

if (!config.db) { console.error('Set DB_NAME (and the other DB_ values) in server/.env first. See server/.env.example.'); process.exit(1); }
const { database, ...server } = config.db;
try {
  const c = await mysql.createConnection({ ...server, multipleStatements: true });
  await c.query('CREATE DATABASE IF NOT EXISTS ?? CHARACTER SET utf8mb4', [database]);
  await c.changeUser({ database });
  await c.query(await readFile(new URL('../sql/schema.sql', import.meta.url), 'utf8'));
  await c.end();
  console.log(`Database "${database}" is ready.`);
} catch (e) { console.error(`The database could not be prepared: ${e.message || e.code}`); process.exit(1); }
