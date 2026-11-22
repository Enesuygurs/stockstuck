import { describe, expect, it } from 'vitest';
import { computeFeatures, DEFAULT_PARAMS, generateSignal, positionSize, sanitizeParams, scoreAt, WARMUP_BARS } from './strategy.js';
import { runBacktest } from './backtest.js';

function series(n, fn) {
  return Array.from({ length: n }, (_, i) => {
    const close = fn(i);
    return { time: 1_700_000_000 + i * 86400, open: close * 0.999, high: close * 1.01, low: close * 0.99, close, volume: 1_000_000 };
  });
}
// Deterministic wiggle so indicators are not degenerate.
const wiggle = (i) => Math.sin(i / 3) * 0.6;

describe('sanitizeParams', () => {
  it('clamps values and keeps exit below entry', () => {
    const p = sanitizeParams({ entryScore: 500, exitScore: 400, stopAtr: -1, commissionPct: 'x' });
    expect(p.entryScore).toBe(95);
    expect(p.exitScore).toBe(30); // clamped to its max, still below entry
    expect(p.stopAtr).toBe(0.5);
    expect(p.commissionPct).toBe(DEFAULT_PARAMS.commissionPct);
  });
});

describe('positionSize', () => {
  it('risks the configured share of equity at the initial stop', () => {
    const params = { ...DEFAULT_PARAMS, riskPerTradePct: 1, maxPositionPct: 100, stopAtr: 2 };
    // 1% of 100,000 = 1,000 risk; stop distance 2 * 5 = 10 -> 100 shares
    expect(positionSize({ equity: 100_000, price: 50, atr: 5, params })).toBe(100);
  });

  it('caps the position at maxPositionPct and supports whole shares', () => {
    const params = { ...DEFAULT_PARAMS, riskPerTradePct: 10, maxPositionPct: 10, stopAtr: 1 };
    expect(positionSize({ equity: 10_000, price: 33, atr: 0.1, params, wholeShares: true })).toBe(30);
  });

  it('returns 0 for invalid inputs', () => {
    expect(positionSize({ equity: 0, price: 10, atr: 1, params: DEFAULT_PARAMS })).toBe(0);
  });
});

describe('scoring', () => {
  it('needs the warm-up period', () => {
    const f = computeFeatures(series(80, (i) => 100 + i));
    expect(scoreAt(f, WARMUP_BARS - 1)).toBeNull();
    expect(scoreAt(f, WARMUP_BARS)).not.toBeNull();
  });

  it('scores a steady uptrend positive and a downtrend negative', () => {
    const up = generateSignal(series(260, (i) => 100 + i * 0.8 + wiggle(i)));
    const down = generateSignal(series(260, (i) => 400 - i * 0.8 + wiggle(i)));
    expect(up.score).toBeGreaterThan(20);
    expect(down.score).toBeLessThan(-20);
    expect(up.reasons.length).toBeGreaterThan(0);
    expect(up.reasons[0]).toHaveProperty('en');
  });
});

describe('runBacktest', () => {
  const params = sanitizeParams({
    entryScore: 5,
    exitScore: -80,
    stopAtr: 50,
    trailAtr: 0,
    targetAtr: 0,
    commissionPct: 0.1,
    slippagePct: 0.05,
  });

  it('refuses short histories', () => {
    expect(
      runBacktest(
        series(40, (i) => 100 + i),
        params,
      ),
    ).toMatchObject({ error: 'NOT_ENOUGH_DATA' });
  });

  it('fills entries at the NEXT bar open (no look-ahead) including slippage', () => {
    const candles = series(200, (i) => 100 + i * 0.5 + wiggle(i));
    const result = runBacktest(candles, params);
    const first = result.trades[0] ?? result.openPosition;
    const idx = candles.findIndex((c) => c.time === first.entryTime);
    expect(idx).toBeGreaterThan(WARMUP_BARS);
    expect(first.entryPrice).toBeCloseTo(candles[idx].open * 1.0005, 6);
  });

  it('charges costs so a flat market loses money', () => {
    const flat = series(200, (i) => 100 + wiggle(i) * 0.01);
    const churn = sanitizeParams({
      entryScore: 5,
      exitScore: 4,
      stopAtr: 50,
      trailAtr: 0,
      targetAtr: 0,
      commissionPct: 0.5,
      slippagePct: 0.5,
    });
    const result = runBacktest(flat, churn);
    if (result.metrics.tradeCount > 0) expect(result.metrics.totalReturnPct).toBeLessThan(0);
  });

  it('applies an entry filter', () => {
    const candles = series(200, (i) => 100 + i * 0.5 + wiggle(i));
    const result = runBacktest(candles, params, { canEnter: () => false });
    expect(result.metrics.tradeCount).toBe(0);
    expect(result.openPosition).toBeNull();
    expect(result.metrics.totalReturnPct).toBeCloseTo(0);
  });

  it('reports buy-and-hold over the same period', () => {
    const candles = series(200, (i) => 100 + i);
    const result = runBacktest(candles, params);
    const start = candles[WARMUP_BARS].close;
    expect(result.metrics.buyHoldReturnPct).toBeCloseTo((candles.at(-1).close / start - 1) * 100);
  });
});
