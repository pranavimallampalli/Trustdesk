import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');

// Load .env from repo root first, then server/.env as fallback (never overrides already-set env vars)
dotenv.config({ path: path.join(REPO_ROOT, '.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const ENV = Object.freeze({
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: Number(process.env.PORT || 3001),
  TURSO_DATABASE_URL:
    process.env.TURSO_DATABASE_URL ||
    `file:${path.join(REPO_ROOT, 'data', 'local', 'trustdesk.db').replace(/\\/g, '/')}`,
  TURSO_AUTH_TOKEN: process.env.TURSO_AUTH_TOKEN || undefined,
  FIXTURE_PACK: process.env.FIXTURE_PACK || 'ecommerce',
  LLM_PROVIDER: (process.env.LLM_PROVIDER || 'gemini').toLowerCase(),
  LLM_MODEL: process.env.LLM_MODEL || 'gemini-3.5-flash-lite',
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
  LLM_TIMEOUT_MS: Number(process.env.LLM_TIMEOUT_MS || 15000),
  REASON_CODES_OVERRIDE_JSON: process.env.REASON_CODES_OVERRIDE_JSON || '',
  REPO_ROOT,
});
