import { createApiApp } from './_server.mjs';

let cachedApp = null;
let initError = null;

function getApp() {
  if (cachedApp) return cachedApp;
  if (initError) throw initError;
  try {
    cachedApp = createApiApp();
    return cachedApp;
  } catch (err) {
    initError = err;
    throw err;
  }
}

export default function handler(req, res) {
  try {
    const app = getApp();
    return app(req, res);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err || 'Server init error');
    console.error('Vercel API init error:', err);
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(
        JSON.stringify({
          error: `Server initialization failed: ${message}`,
          code: 'api_init_error',
        })
      );
    }
  }
}
