import { createApp } from '../server/src/app.js';

// Vercel serverless entrypoint reusing the exact same Express app.
const app = createApp({ autoInit: true });

export default app;
