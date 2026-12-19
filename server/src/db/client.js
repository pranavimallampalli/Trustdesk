import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { ENV } from '../config/env.js';

let singletonClient = null;

function ensureLocalDirIfFileUrl(url) {
  if (!url.startsWith('file:')) return;
  const rawPath = url.slice('file:'.length);
  if (rawPath === ':memory:' || rawPath.length === 0) return;

  const resolved = path.isAbsolute(rawPath)
    ? rawPath
    : path.resolve(ENV.REPO_ROOT, rawPath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
}

/**
 * Creates a libSQL/Turso client compatible with:
 * - In-memory testing: ':memory:'
 * - Local SQLite-compatible file: 'file:./data/local/trustdesk.db'
 * - Remote Turso serverless DB: 'libsql://<db>.turso.io' + authToken
 */
export function createDbClient({
  url = ENV.TURSO_DATABASE_URL,
  authToken = ENV.TURSO_AUTH_TOKEN,
} = {}) {
  const normalizedUrl =
    url.startsWith('file:./') || url.startsWith('file:../')
      ? `file:${path.resolve(ENV.REPO_ROOT, url.slice('file:'.length)).replace(/\\/g, '/')}`
      : url;

  ensureLocalDirIfFileUrl(normalizedUrl);

  const config = { url: normalizedUrl };
  if (authToken && !normalizedUrl.startsWith('file:') && normalizedUrl !== ':memory:') {
    config.authToken = authToken;
  }

  return createClient(config);
}

export function getDb() {
  if (!singletonClient) {
    singletonClient = createDbClient();
  }
  return singletonClient;
}

export function closeDb() {
  if (singletonClient && typeof singletonClient.close === 'function') {
    singletonClient.close();
  }
  singletonClient = null;
}
