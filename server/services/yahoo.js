/**
 * Yahoo Finance public endpoints (chart, search, news).
 * Not an official API: everything here fails loudly instead of inventing data.
 */
import { TtlCache } from '../lib/cache.js';
import { createLimiter, fetchJson, NotFoundError, UpstreamError } from '../lib/http.js';

const HOSTS = ['https://query1.finance.yahoo.com', 'https://query2.finance.yahoo.com'];
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  Accept: 'application/json',
};

export const VALID_RANGES = ['1d', '5d', '1mo', '3mo', '6mo', 'ytd', '1y', '2y', '5y', '10y', 'max'];
export const VALID_INTERVALS = ['1m', '2m', '5m', '15m', '30m', '60m', '90m', '1h', '1d', '5d', '1wk', '1mo', '3mo'];

const limit = createLimiter(8);
const chartCache = new TtlCache({ maxEntries: 1500 });
const searchCache = new TtlCache({ maxEntries: 300 });

async function getFromHosts(path, timeoutMs) {
  let lastError;
  for (const host of HOSTS) {
    try {
      return await limit(() => fetchJson(`${host}${path}`, { headers: HEADERS, timeoutMs }));
    } catch (err) {
      if (err instanceof NotFoundError) throw err;
      lastError = err;
    }
  }
  throw lastError || new UpstreamError('Yahoo Finance unavailable');
}

function chartTtl(range, interval) {
  if (range === '1d' || range === '5d' || /m$|h$/.test(interval)) return 15_000;
  if (range === '1mo' || range === '3mo') return 120_000;
  return 600_000;
}

/**
 * Raw chart result: { meta, timestamp[], indicators.quote[0]{open,high,low,close,volume} }
 */
export async function getYahooChart(symbol, range = '1mo', interval = '1d') {
  const r = VALID_RANGES.includes(range) ? range : '1mo';
  const i = VALID_INTERVALS.includes(interval) ? interval : '1d';
  const key = `${symbol}|${r}|${i}`;
  return chartCache.getOrLoad(key, chartTtl(r, i), async () => {
    const path = `/v8/finance/chart/${encodeURIComponent(symbol)}?range=${r}&interval=${i}&includePrePost=false`;
    const data = await getFromHosts(path, 7000);
    const result = data?.chart?.result?.[0];
    if (!result || !result.meta) {
      const message = data?.chart?.error?.description;
      throw new NotFoundError(message ? `Yahoo: ${message}` : `No data for ${symbol}`);
    }
    if (!Number.isFinite(result.meta.regularMarketPrice) && !(result.timestamp?.length > 0)) {
      throw new NotFoundError(`No price data for ${symbol}`);
    }
    return result;
  });
}

/**
 * Converts a raw Yahoo chart result into clean candles. Missing O/H/L fall back to the close
 * of the same bar; bars without a close are dropped.
 */
export function candlesFromChart(result) {
  const ts = result?.timestamp || [];
  const q = result?.indicators?.quote?.[0] || {};
  const candles = [];
  for (let i = 0; i < ts.length; i++) {
    const close = q.close?.[i];
    if (close === null || close === undefined || !Number.isFinite(close)) continue;
    const open = Number.isFinite(q.open?.[i]) ? q.open[i] : close;
    const high = Number.isFinite(q.high?.[i]) ? q.high[i] : Math.max(open, close);
    const low = Number.isFinite(q.low?.[i]) ? q.low[i] : Math.min(open, close);
    candles.push({ time: ts[i], open, high, low, close, volume: Number.isFinite(q.volume?.[i]) ? q.volume[i] : 0 });
  }
  return candles;
}

export async function yahooSearch(query, { quotesCount = 8, newsCount = 0 } = {}) {
  const key = `${query.toLowerCase()}|${quotesCount}|${newsCount}`;
  return searchCache.getOrLoad(key, newsCount > 0 ? 300_000 : 600_000, async () => {
    const path = `/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=${quotesCount}&newsCount=${newsCount}`;
    return getFromHosts(path, 5000);
  });
}
