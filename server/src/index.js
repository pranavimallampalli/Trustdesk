import { ENV } from './config/env.js';
import { createApp, ensureDbReady } from './app.js';
import { getDb } from './db/client.js';

const db = getDb();
await ensureDbReady(db);

const app = createApp({ db, autoInit: false });
app.listen(ENV.PORT, () => {
  console.log(`TrustDesk server listening on http://localhost:${ENV.PORT}`);
});
