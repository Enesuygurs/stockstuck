/**
 * HTTP helpers shared by the market data services.
 */
import { localize } from './messages.js';

export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.details = details;
  }
}

/**
 * Error with a translatable message (see lib/messages.js). The API error handler renders
 * it in the caller's language; `message` holds the Turkish text for logs.
 */
export function appError(status, code, vars = {}) {
  const err = new HttpError(status, localize(code, vars, 'tr'));
  err.code = code;
  err.vars = vars;
  return err;
}

export class NotFoundError extends HttpError {
  constructor(message, code, vars) {
    super(404, message);
    this.name = 'NotFoundError';
    if (code) {
      this.code = code;
      this.vars = vars;
    }
  }
}

/** Upstream failures are shown to users as "the data source is unavailable (<source>)". */
export class UpstreamError extends HttpError {
  constructor(message, details) {
    super(502, message, details);
    this.name = 'UpstreamError';
    this.code = 'upstreamUnavailable';
    this.vars = { source: details?.source || 'Yahoo / TEFAS' };
  }
}

/**
 * fetch + JSON parse with a hard timeout. Throws UpstreamError (or NotFoundError on 404).
 */
export async function fetchJson(url, { method = 'GET', headers = {}, body, timeoutMs = 8000 } = {}) {
  let res;
  try {
    res = await fetch(url, { method, headers, body, signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    throw new UpstreamError(`Upstream request failed: ${err.name === 'TimeoutError' ? 'timeout' : err.message}`, {
      source: new URL(url).host,
    });
  }
  if (res.status === 404) throw new NotFoundError(`Not found upstream (${new URL(url).host})`);
  if (!res.ok)
    throw new UpstreamError(`Upstream HTTP ${res.status} (${new URL(url).host})`, { status: res.status, source: new URL(url).host });
  try {
    return await res.json();
  } catch {
    throw new UpstreamError(`Upstream returned invalid JSON (${new URL(url).host})`, { source: new URL(url).host });
  }
}

/**
 * Minimal promise concurrency limiter (like p-limit).
 * @param {number} concurrency
 * @returns {<T>(fn: () => Promise<T>) => Promise<T>}
 */
export function createLimiter(concurrency) {
  let active = 0;
  const queue = [];

  const next = () => {
    if (active >= concurrency || queue.length === 0) return;
    active++;
    const { fn, resolve, reject } = queue.shift();
    Promise.resolve()
      .then(fn)
      .then(resolve, reject)
      .finally(() => {
        active--;
        next();
      });
  };

  return (fn) =>
    new Promise((resolve, reject) => {
      queue.push({ fn, resolve, reject });
      next();
    });
}

/**
 * Runs `fn` for every item and returns only fulfilled results (in input order).
 */
export async function mapSettled(items, fn) {
  const results = await Promise.allSettled(items.map((item) => fn(item)));
  return results.filter((r) => r.status === 'fulfilled' && r.value != null).map((r) => r.value);
}

export function round(value, decimals = 2) {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}

export function priceDecimals(price, { isFund = false, isForex = false } = {}) {
  if (isFund) return 6;
  if (isForex) return 4;
  if (!Number.isFinite(price)) return 2;
  if (Math.abs(price) < 1) return 6;
  if (Math.abs(price) < 10) return 4;
  return 2;
}

export function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
