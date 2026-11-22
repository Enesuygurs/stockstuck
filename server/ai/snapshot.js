/**
 * Builds everything the AI page needs for one symbol: live quote, 2y daily candles,
 * latest quant signal, backtest of the same rules, technical summary and headlines.
 * The compact `llmInput` object is what the LLM analyst sees.
 */
import { round } from '../lib/http.js';
import { getCandles, getQuote } from '../services/marketData.js';
import { getNews } from '../services/news.js';
import { analyzeTechnicals } from '../services/technical.js';
import { runBacktest } from './backtest.js';
import { generateSignal } from './strategy.js';

function periodReturn(candles, bars) {
  if (candles.length <= bars) return null;
  const a = candles[candles.length - 1 - bars].close;
  const b = candles[candles.length - 1].close;
  return a > 0 ? round((b / a - 1) * 100, 2) : null;
}

export async function buildSnapshot(symbol, { hint, params, withNews = true } = {}) {
  const [quote, chart] = await Promise.all([getQuote(symbol, { hint }), getCandles(symbol, '2y', '1d', { hint })]);
  const candles = chart.candles;
  const isFund = chart.pricingType === 'DAILY_NAV';
  const signal = generateSignal(candles, params);
  const technicals = analyzeTechnicals(candles.slice(-260), { symbol: chart.symbol, name: quote.trName, isFund });
  const backtest = runBacktest(candles, params, { wholeShares: chart.currency === 'TRY' });
  const news = withNews && !isFund ? await getNews(symbol, { hint, limit: 6 }).catch(() => []) : [];

  const bt = backtest.error ? null : backtest.metrics;
  const llmInput = {
    asOf: new Date().toISOString().slice(0, 10),
    asset: {
      symbol: chart.symbol,
      name: quote.longName || quote.trName,
      assetType: chart.assetType,
      currency: chart.currency,
      exchange: quote.exchange,
      sector: quote.sector,
      pricingType: chart.pricingType,
    },
    price: {
      last: quote.price,
      changePercentToday: quote.changePercent,
      fiftyTwoWeekHigh: quote.fiftyTwoWeekHigh,
      fiftyTwoWeekLow: quote.fiftyTwoWeekLow,
      returnsPct: {
        '1w': periodReturn(candles, 5),
        '1m': periodReturn(candles, 21),
        '3m': periodReturn(candles, 63),
        '1y': periodReturn(candles, 252),
      },
      historyBars: candles.length,
    },
    indicators: technicals && {
      compositeScore0to100: technicals.score,
      rating: technicals.ratingEn,
      rsi14: technicals.indicators.rsi.value,
      macdHistogram: technicals.indicators.macd.histogram,
      stochasticK: technicals.indicators.stochastic.k,
      bollingerPercentB: technicals.indicators.bollingerBands.percentB,
      atr14: technicals.indicators.atr,
      adx14: technicals.indicators.adx,
      trend: technicals.outlook.trend,
      ema50AboveEma200: technicals.outlook.isGoldenCross,
    },
    quantSignal: signal && {
      action: signal.action,
      scoreMinus100to100: signal.score,
      previousScore: signal.previousScore,
      confidence: signal.confidence,
      components: signal.components,
      stop: round(signal.plan.stop, 6),
      target: signal.plan.target !== null ? round(signal.plan.target, 6) : null,
      reasons: signal.reasons.map((r) => r.en),
    },
    backtestOfQuantModel: bt && {
      years: backtest.period.years,
      totalReturnPct: round(bt.totalReturnPct, 2),
      buyAndHoldReturnPct: round(bt.buyHoldReturnPct, 2),
      maxDrawdownPct: round(bt.maxDrawdownPct, 2),
      buyAndHoldMaxDrawdownPct: round(bt.buyHoldMaxDrawdownPct, 2),
      sharpe: bt.sharpe !== null ? round(bt.sharpe, 2) : null,
      trades: bt.tradeCount,
      winRatePct: bt.winRatePct !== null ? round(bt.winRatePct, 1) : null,
    },
    headlines: news.map((n) => ({
      title: n.title,
      publisher: n.publisher,
      date: n.publishedAt ? new Date(n.publishedAt).toISOString().slice(0, 10) : null,
    })),
  };

  return {
    quote,
    chart: { symbol: chart.symbol, currency: chart.currency, pricingType: chart.pricingType, candles },
    signal,
    technicals,
    backtest,
    news,
    llmInput,
  };
}
