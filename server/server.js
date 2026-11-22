/**
 * StockStuck API server.
 *
 * Dev:  `npm run dev` (Vite proxies /api to this server, so the browser sees one origin).
 * Prod: `npm run build && npm start` serves the built client from ../dist as well.
 *
 * Env: PORT (3001), HOST (127.0.0.1), CORS_ORIGIN (optional, comma-separated),
 *      ANTHROPIC_API_KEY (optional, enables the LLM analyst), ANTHROPIC_MODEL, ANTHROPIC_EFFORT.
 */
import express from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HttpError } from './lib/http.js';
import { languageOf, localize } from './lib/messages.js';
import { localizeResponses } from './lib/localizeResponse.js';
import { marketRouter } from './routes/market.js';
import { aiRouter } from './routes/ai.js';
import { initTrader } from './ai/traderService.js';
import { userDataRouter } from './routes/userData.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3001;
const HOST = process.env.HOST || '127.0.0.1';
const allowedOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

// Only explicitly configured origins get CORS headers (none by default).
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
  }
  next();
});

// State-changing requests must be JSON. Browsers cannot send a cross-site JSON request
// without a CORS preflight, so other websites cannot drive the demo trader, the LLM or user data.
app.use('/api', (req, res, next) => {
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !req.is('application/json')) {
    return res.status(415).json({ success: false, error: localize('jsonRequired', {}, languageOf(req)) });
  }
  next();
});

app.get('/api/health', (_req, res) => res.json({ success: true, data: { status: 'ok', time: Date.now() } }));
app.use('/api', localizeResponses);
app.use('/api', marketRouter);
app.use('/api/ai', aiRouter);
app.use('/api/user-data', userDataRouter);
app.use('/api', (req, res) => res.status(404).json({ success: false, error: localize('unknownEndpoint', {}, languageOf(req)) }));

// Serve the production build when it exists.
const distDir = path.resolve(here, '..', 'dist');
if (existsSync(path.join(distDir, 'index.html'))) {
  app.use(express.static(distDir, { index: false, maxAge: '1h' }));
  app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(distDir, 'index.html')));
}

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, _next) => {
  const status = err instanceof HttpError ? err.status : err.type === 'entity.parse.failed' ? 400 : 500;
  if (status >= 500 && !(err instanceof HttpError)) console.error(`[api] ${req.method} ${req.originalUrl}:`, err);
  const lang = languageOf(req);
  // Coded errors are rendered in the caller's language; unexpected 500s never leak internals.
  const error = err.code
    ? localize(err.code, err.vars, lang)
    : status === 400 && err.type === 'entity.parse.failed'
      ? localize('badJson', {}, lang)
      : status >= 500 && !(err instanceof HttpError)
        ? localize('serverError', {}, lang)
        : err.message;
  res.status(status).json({ success: false, error, code: err.code });
});

await initTrader();

app.listen(PORT, HOST, () => {
  console.log(`StockStuck API listening on http://${HOST}:${PORT}`);
});
