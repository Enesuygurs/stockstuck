/**
 * AI Trading endpoints: quant signals, scanner, backtests, LLM analyst and the demo AI trader.
 */
import { Router } from 'express';
import { STOCKS_DATABASE } from '../data/stockDatabase.js';
import { appError, createLimiter } from '../lib/http.js';
import { isValidSymbol } from '../services/assets.js';
import { getCandles, getQuote } from '../services/marketData.js';
import { runBacktest } from '../ai/backtest.js';
import { analyzeSnapshot, llmStatus } from '../ai/llm.js';
import { trader, traderEvents } from '../ai/traderService.js';
import { buildSnapshot } from '../ai/snapshot.js';
import { DEFAULT_PARAMS, generateSignal, sanitizeParams } from '../ai/strategy.js';

export const aiRouter = Router();

const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const HINTS = ['stock', 'fund', 'commodity', 'forex', 'crypto', 'index'];

function symbolParam(req) {
  const raw = decodeURIComponent(req.params.symbol || '');
  if (!isValidSymbol(raw)) throw appError(400, 'invalidSymbol', { symbol: raw });
  return raw.toUpperCase();
}
const hintOf = (req) => (HINTS.includes(String(req.query.type)) ? String(req.query.type) : undefined);

function paramsFrom(source) {
  try {
    return sanitizeParams(typeof source === 'string' ? JSON.parse(source) : source || {});
  } catch {
    return sanitizeParams({});
  }
}

aiRouter.get('/status', (_req, res) => {
  const t = trader.snapshot();
  res.json({
    success: true,
    data: { llm: llmStatus(), defaults: DEFAULT_PARAMS, trader: { enabled: t.enabled, running: t.running, lastRunAt: t.lastRunAt } },
  });
});

aiRouter.get(
  '/signal/:symbol',
  asyncRoute(async (req, res) => {
    const symbol = symbolParam(req);
    const params = paramsFrom(req.query.params);
    const snap = await buildSnapshot(symbol, { hint: hintOf(req), params, withNews: false });
    if (!snap.signal) throw appError(422, 'notEnoughHistorySignal');
    res.json({
      success: true,
      data: {
        symbol: snap.chart.symbol,
        name: snap.quote.trName || snap.quote.shortName,
        currency: snap.chart.currency,
        assetType: snap.quote.assetType,
        pricingType: snap.chart.pricingType,
        quote: snap.quote,
        signal: snap.signal,
        backtest: snap.backtest.error ? null : { metrics: snap.backtest.metrics, period: snap.backtest.period },
      },
    });
  }),
);

const UNIVERSES = {
  BIST: () => STOCKS_DATABASE.BIST.map((s) => s.symbol),
  US: () => STOCKS_DATABASE.US.map((s) => s.symbol),
  ETF: () => STOCKS_DATABASE.FUNDS.map((s) => s.symbol),
};

aiRouter.get(
  '/scan',
  asyncRoute(async (req, res) => {
    const params = paramsFrom(req.query.params);
    let symbols;
    if (req.query.symbols) {
      symbols = String(req.query.symbols)
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(isValidSymbol);
    } else {
      const universe = String(req.query.universe || 'BIST').toUpperCase();
      if (!UNIVERSES[universe]) throw appError(400, 'invalidParam', { name: 'universe', allowed: 'BIST | US | ETF' });
      symbols = UNIVERSES[universe]();
    }
    symbols = [...new Set(symbols)].slice(0, 80);

    const limit = createLimiter(6);
    const failed = [];
    const rows = (
      await Promise.all(
        symbols.map((sym) =>
          limit(async () => {
            try {
              const chart = await getCandles(sym, '1y', '1d');
              const signal = generateSignal(chart.candles, params);
              if (!signal) {
                failed.push({ symbol: sym, error: 'Yetersiz geçmiş veri' });
                return null;
              }
              const quote = await getQuote(chart.symbol).catch(() => null);
              return {
                symbol: chart.symbol,
                name: quote?.trName || quote?.shortName || chart.symbol,
                currency: chart.currency,
                assetType: chart.assetType,
                price: quote?.price ?? signal.price,
                changePercent: quote?.changePercent ?? null,
                action: signal.action,
                score: signal.score,
                previousScore: signal.previousScore,
                confidence: signal.confidence,
                components: signal.components,
                stop: signal.plan.stop,
                target: signal.plan.target,
                atrPercent: signal.atrPercent,
                rsi: signal.rsi,
                topReasons: signal.reasons.filter((r) => r.impact !== 'neutral').slice(0, 3),
              };
            } catch (err) {
              failed.push({ symbol: sym, error: err.message });
              return null;
            }
          }),
        ),
      )
    ).filter(Boolean);

    rows.sort((a, b) => b.score - a.score);
    res.json({ success: true, data: rows, failed, params });
  }),
);

aiRouter.post(
  '/backtest',
  asyncRoute(async (req, res) => {
    const { symbol, range = '2y', type, sizing = 'full' } = req.body || {};
    if (!['full', 'risk'].includes(sizing)) throw appError(400, 'invalidParam', { name: 'sizing', allowed: 'full | risk' });
    if (!isValidSymbol(symbol)) throw appError(400, 'symbolRequired');
    if (!['1y', '2y', '5y', '10y', 'max'].includes(range))
      throw appError(400, 'invalidParam', { name: 'range', allowed: '1y | 2y | 5y | 10y | max' });
    const params = paramsFrom(req.body?.params);
    const chart = await getCandles(symbol, range, '1d', { hint: HINTS.includes(type) ? type : undefined });
    const result = runBacktest(chart.candles, params, { wholeShares: chart.currency === 'TRY', sizing });
    if (result.error) throw appError(422, 'notEnoughHistoryBacktest', { bars: result.bars, min: result.minBars });
    res.json({ success: true, data: { symbol: chart.symbol, currency: chart.currency, pricingType: chart.pricingType, range, ...result } });
  }),
);

aiRouter.post(
  '/analyze/:symbol',
  asyncRoute(async (req, res) => {
    const symbol = symbolParam(req);
    if (!llmStatus().configured) {
      throw appError(503, 'llmDisabled');
    }
    const language = req.body?.language === 'en' ? 'en' : 'tr';
    const params = paramsFrom(req.body?.params);
    const snap = await buildSnapshot(symbol, { hint: hintOf(req), params });
    const analysis = await analyzeSnapshot(snap.llmInput, { language, cacheKey: `${snap.chart.symbol}|${JSON.stringify(params)}` });
    res.json({ success: true, data: { symbol: snap.chart.symbol, analysis, input: snap.llmInput } });
  }),
);

// ---- Demo AI trader -----------------------------------------------------------------
aiRouter.get('/trader', (_req, res) => res.json({ success: true, data: trader.snapshot() }));

// Server-Sent Events: pushes the trader state whenever it changes (ticks, orders, settings).
aiRouter.get('/trader/events', (req, res) => {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  const send = () => res.write(`event: state\ndata: ${JSON.stringify(trader.snapshot())}\n\n`);
  send();
  const onChange = () => send();
  traderEvents.on('change', onChange);
  const heartbeat = setInterval(() => res.write(': ping\n\n'), 20_000);
  req.on('close', () => {
    clearInterval(heartbeat);
    traderEvents.off('change', onChange);
  });
});

aiRouter.put(
  '/trader/config',
  asyncRoute(async (req, res) => res.json({ success: true, data: await trader.updateConfig(req.body || {}) })),
);
aiRouter.post(
  '/trader/start',
  asyncRoute(async (_req, res) => res.json({ success: true, data: await trader.start() })),
);
aiRouter.post(
  '/trader/stop',
  asyncRoute(async (_req, res) => res.json({ success: true, data: await trader.stop() })),
);
aiRouter.post(
  '/trader/reset',
  asyncRoute(async (_req, res) => res.json({ success: true, data: await trader.reset() })),
);
aiRouter.post(
  '/trader/close-all',
  asyncRoute(async (_req, res) => res.json({ success: true, data: await trader.closeAll() })),
);
aiRouter.post(
  '/trader/run',
  asyncRoute(async (_req, res) => {
    const { state, result } = await trader.runNow();
    res.json({ success: true, data: state, result });
  }),
);
aiRouter.post(
  '/trader/positions/:id/close',
  asyncRoute(async (req, res) => {
    const { trade, state } = await trader.closePosition(String(req.params.id));
    if (!trade) throw appError(404, 'positionNotFound');
    res.json({ success: true, data: state, trade });
  }),
);
aiRouter.post(
  '/trader/evaluate',
  asyncRoute(async (req, res) => {
    const symbol = String(req.body?.symbol || '')
      .trim()
      .toUpperCase();
    if (!isValidSymbol(symbol)) throw appError(400, 'symbolRequired');
    const { result, state } = await trader.evaluate(symbol);
    res.json({ success: true, data: state, result });
  }),
);
