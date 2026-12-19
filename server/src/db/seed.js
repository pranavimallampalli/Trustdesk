import { getDb, closeDb } from './client.js';
import { initSchema } from './schema.js';
import { seedFixturePack } from './seedLoader.js';
import { ENV } from '../config/env.js';

const db = getDb();
await initSchema(db);
const result = await seedFixturePack(db, ENV.FIXTURE_PACK);
console.log(`Seeded fixture pack "${result.pack}":`, result.counts);
closeDb();
