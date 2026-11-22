/**
 * Long-only, single-asset backtest of the signal model.
 *
 * Rules (no look-ahead):
 *  - The score is computed at the close of bar i.
 *  - Entries/exits triggered by the score execute at the OPEN of bar i+1.
 *  - Stop-loss and take-profit are checked against bar i+1's low/high; when both are hit in the
 *    same bar the stop is assumed first (conservative). Gaps fill at the open.
 *  - Commission and slippage are charged on both sides.
 *  - sizing 'full' (default) puts all cash in on each entry, which measures the timing of the
 *    signal against buy-and-hold; 'risk' uses the paper bot's risk-based position size.
 */
import { computeFeatures, positionSize, scoreAt, WARMUP_BARS } from './strategy.js';

const START_EQUITY = 100_000;

function pctChange(a, b) {
  return a > 0 ? (b / a - 1) * 100 : 0;
}

function downsample(points, max = 400) {
  if (points.length <= max) return points;
  const step = (points.length - 1) / (max - 1);
  const out = [];
  for (let k = 0; k < max; k++) out.push(points[Math.round(k * step)]);
  return out;
}

/**
 * @param {object} [opts]
 * @param {(bar: object) => boolean} [opts.canEnter] optional entry filter (e.g. higher-timeframe trend);
 *   it must only use information available at that bar's close.
 */
export function runBacktest(candles, params, { wholeShares = false, sizing = 'full', canEnter } = {}) {
  if (!candles || candles.length < WARMUP_BARS + 30) {
    return { error: 'NOT_ENOUGH_DATA', minBars: WARMUP_BARS + 30, bars: candles?.length || 0 };
  }
  const f = computeFeatures(candles);
  const cost = (params.commissionPct + params.slippagePct) / 100;

  let cash = START_EQUITY;
  let shares = 0;
  let position = null; // { entryPrice, entryTime, stop, target, highestClose, cost }
  let pendingEntry = false;
  let pendingExit = false;
  let barsInMarket = 0;
  const trades = [];
  const curve = [];
  const start = WARMUP_BARS;
  const startPrice = candles[start].close;

  const closePosition = (bar, rawPrice, reason) => {
    const fill = rawPrice * (1 - params.slippagePct / 100);
    const proceeds = shares * fill * (1 - params.commissionPct / 100);
    const pnl = proceeds - position.cost;
    trades.push({
      entryTime: position.entryTime,
      exitTime: bar.time,
      entryPrice: position.entryPrice,
      exitPrice: fill,
      shares,
      pnl,
      returnPct: (pnl / position.cost) * 100,
      bars: position.bars,
      exitReason: reason,
    });
    cash += proceeds;
    shares = 0;
    position = null;
  };

  for (let i = start; i < candles.length; i++) {
    const bar = candles[i];

    // 1) Orders decided at the previous close execute at this bar's open.
    if (position && pendingExit) {
      closePosition(bar, bar.open, 'SIGNAL');
    } else if (!position && pendingEntry) {
      const atr = f.atr[i - 1];
      const fill = bar.open * (1 + params.slippagePct / 100);
      const equity = cash;
      const maxAffordable = cash / (fill * (1 + params.commissionPct / 100));
      let qty = sizing === 'risk' ? positionSize({ equity, price: fill, atr, params, wholeShares }) : maxAffordable;
      qty = Math.min(qty, wholeShares ? Math.floor(maxAffordable) : maxAffordable);
      if (qty > 0) {
        const spend = qty * fill * (1 + params.commissionPct / 100);
        cash -= spend;
        shares = qty;
        position = {
          entryPrice: fill,
          entryTime: bar.time,
          stop: fill - params.stopAtr * atr,
          target: params.targetAtr > 0 ? fill + params.targetAtr * atr : null,
          highestClose: fill,
          cost: spend,
          bars: 0,
        };
      }
    }
    pendingEntry = false;
    pendingExit = false;

    // 2) Intrabar stop / target.
    if (position) {
      position.bars++;
      if (bar.low <= position.stop) {
        closePosition(bar, Math.min(bar.open, position.stop), 'STOP');
      } else if (position.target !== null && bar.high >= position.target) {
        closePosition(bar, Math.max(bar.open, position.target), 'TARGET');
      }
    }

    // 3) Signal at the close decides tomorrow's action.
    const s = scoreAt(f, i);
    if (s) {
      if (position && s.score <= params.exitScore) pendingExit = true;
      if (!position && s.score >= params.entryScore && i < candles.length - 1 && (!canEnter || canEnter(bar))) pendingEntry = true;
    }

    // 4) Trailing stop from the highest close.
    if (position) {
      barsInMarket++;
      position.highestClose = Math.max(position.highestClose, bar.close);
      if (params.trailAtr > 0 && f.atr[i]) {
        position.stop = Math.max(position.stop, position.highestClose - params.trailAtr * f.atr[i]);
      }
    }

    curve.push({ time: bar.time, equity: cash + shares * bar.close, benchmark: START_EQUITY * (bar.close / startPrice) });
  }

  const lastBar = candles[candles.length - 1];
  const finalEquity = cash + shares * lastBar.close;

  // ---- Metrics ----
  let peak = -Infinity;
  let maxDd = 0;
  let peakBench = -Infinity;
  let maxDdBench = 0;
  const dailyReturns = [];
  for (let k = 0; k < curve.length; k++) {
    peak = Math.max(peak, curve[k].equity);
    maxDd = Math.min(maxDd, curve[k].equity / peak - 1);
    peakBench = Math.max(peakBench, curve[k].benchmark);
    maxDdBench = Math.min(maxDdBench, curve[k].benchmark / peakBench - 1);
    if (k > 0) dailyReturns.push(curve[k].equity / curve[k - 1].equity - 1);
  }
  const mean = dailyReturns.reduce((a, b) => a + b, 0) / (dailyReturns.length || 1);
  const sd = Math.sqrt(dailyReturns.reduce((a, b) => a + (b - mean) ** 2, 0) / (dailyReturns.length || 1));
  const downside = Math.sqrt(dailyReturns.reduce((a, b) => a + Math.min(0, b) ** 2, 0) / (dailyReturns.length || 1));
  const years = Math.max((lastBar.time - candles[start].time) / (365.25 * 86400), 1 / 365);
  const barsPerYear = curve.length / years;

  const wins = trades.filter((t) => t.pnl > 0);
  const losses = trades.filter((t) => t.pnl <= 0);
  const grossWin = wins.reduce((a, t) => a + t.pnl, 0);
  const grossLoss = Math.abs(losses.reduce((a, t) => a + t.pnl, 0));

  return {
    params,
    sizing,
    period: { from: candles[start].time, to: lastBar.time, bars: curve.length, years: Math.round(years * 100) / 100 },
    metrics: {
      startEquity: START_EQUITY,
      finalEquity,
      totalReturnPct: pctChange(START_EQUITY, finalEquity),
      buyHoldReturnPct: pctChange(startPrice, lastBar.close),
      cagrPct: (Math.pow(finalEquity / START_EQUITY, 1 / years) - 1) * 100,
      maxDrawdownPct: maxDd * 100,
      buyHoldMaxDrawdownPct: maxDdBench * 100,
      sharpe: sd > 0 ? (mean / sd) * Math.sqrt(barsPerYear) : null,
      sortino: downside > 0 ? (mean / downside) * Math.sqrt(barsPerYear) : null,
      tradeCount: trades.length,
      winRatePct: trades.length ? (wins.length / trades.length) * 100 : null,
      // null when there are no losing trades (the ratio would be infinite)
      profitFactor: grossLoss > 0 ? grossWin / grossLoss : null,
      avgTradePct: trades.length ? trades.reduce((a, t) => a + t.returnPct, 0) / trades.length : null,
      bestTradePct: trades.length ? Math.max(...trades.map((t) => t.returnPct)) : null,
      worstTradePct: trades.length ? Math.min(...trades.map((t) => t.returnPct)) : null,
      exposurePct: (barsInMarket / curve.length) * 100,
      costPerSidePct: cost * 100,
    },
    openPosition: position
      ? {
          entryPrice: position.entryPrice,
          entryTime: position.entryTime,
          shares,
          stop: position.stop,
          target: position.target,
          markPrice: lastBar.close,
        }
      : null,
    trades: trades.slice(-100),
    equityCurve: downsample(curve),
  };
}
