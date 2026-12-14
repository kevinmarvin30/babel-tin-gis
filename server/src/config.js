import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(root, '.env'), quiet: true });
const e = process.env;

export const config = {
  host: e.HOST || '127.0.0.1',
  port: Number(e.PORT) || 4000,
  clientOrigin: (e.CLIENT_ORIGIN || 'http://localhost:5173').split(',').map((s) => s.trim()),
  uploadDir: path.resolve(root, e.UPLOAD_DIR || 'data'),
  maxBytes: (Number(e.MAX_UPLOAD_MB) || 600) * 1e6,
  // MySQL is used only when DB_NAME is set.
  db: e.DB_NAME ? { host: e.DB_HOST || '127.0.0.1', port: Number(e.DB_PORT) || 3306, user: e.DB_USER || 'root', password: e.DB_PASSWORD || '', database: e.DB_NAME } : null,
};
