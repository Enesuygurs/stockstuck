import { describe, expect, it } from 'vitest';
import {
  analyzeTechnicals,
  atrSeries,
  bollingerSeries,
  emaSeries,
  macdSeries,
  ratingForScore,
  rsiSeries,
  smaSeries,
  stochasticSeries,
} from './technical.js';

const ramp = (n, start = 1, step = 1) => Array.from({ length: n }, (_, i) => start + i * step);

describe('moving averages', () => {
  it('computes a simple moving average with leading nulls', () => {
    expect(smaSeries([1, 2, 3, 4, 5], 3)).toEqual([null, null, 2, 3, 4]);
  });

  it('seeds the EMA with the SMA and then smooths', () => {
    const ema = emaSeries([1, 2, 3, 4, 5], 3);
    expect(ema.slice(0, 2)).toEqual([null, null]);
    expect(ema[2]).toBe(2);
    expect(ema[3]).toBeCloseTo(3); // 4*0.5 + 2*0.5
    expect(ema[4]).toBeCloseTo(4);
  });
});

describe('oscillators', () => {
  it('returns RSI 50 for a perfectly flat series and 100 for a straight rise', () => {
    expect(rsiSeries(Array(30).fill(10)).at(-1)).toBe(50);
    expect(rsiSeries(ramp(30)).at(-1)).toBe(100);
    expect(rsiSeries(ramp(30, 100, -1)).at(-1)).toBe(0);
  });

  it('computes stochastic %D as the 3-period average of %K', () => {
    const closes = ramp(40).map((v, i) => v + (i % 3));
    const highs = closes.map((c) => c + 1);
    const lows = closes.map((c) => c - 1);
    const { k, d } = stochasticSeries(highs, lows, closes, 14, 3);
    const last = k.length - 1;
    expect(d[last]).toBeCloseTo((k[last] + k[last - 1] + k[last - 2]) / 3);
  });

  it('has a positive MACD histogram while an uptrend accelerates', () => {
    const closes = ramp(60).map((v) => v * v * 0.01 + 50);
    expect(macdSeries(closes).histogram.at(-1)).toBeGreaterThan(0);
  });
});

describe('volatility', () => {
  it('computes ATR equal to a constant true range', () => {
    const closes = Array(30).fill(100);
    const atr = atrSeries(
      closes.map((c) => c + 2),
      closes.map((c) => c - 2),
      closes,
      14,
    );
    expect(atr.at(-1)).toBeCloseTo(4);
  });

  it('collapses Bollinger bands on a flat series', () => {
    const bb = bollingerSeries(Array(25).fill(5));
    expect(bb.upper.at(-1)).toBe(5);
    expect(bb.lower.at(-1)).toBe(5);
  });
});

describe('analyzeTechnicals', () => {
  const candles = (closes) => closes.map((c, i) => ({ time: i * 86400, open: c, high: c * 1.01, low: c * 0.99, close: c }));

  it('rates a long uptrend as a buy and uses the shared rating bands', () => {
    const result = analyzeTechnicals(candles(ramp(250, 100, 0.5)), { symbol: 'TEST' });
    expect(result.score).toBeGreaterThanOrEqual(60);
    expect(result).toMatchObject(ratingForScore(result.score));
    expect(result.outlook.riskReward).toBeCloseTo(1.5);
  });

  it('marks moving averages without enough history as N/A', () => {
    const result = analyzeTechnicals(candles(ramp(60, 100, 0.5)), { symbol: 'TEST' });
    expect(result.movingAverages.list.find((m) => m.name === 'SMA (200)')).toMatchObject({ value: null, signal: 'N/A' });
  });

  it('returns no pivots for flat daily-NAV bars', () => {
    const flat = ramp(60, 1, 0.001).map((c, i) => ({ time: i * 86400, open: c, high: c, low: c, close: c }));
    expect(analyzeTechnicals(flat, { symbol: 'FUND', isFund: true }).pivots).toBeNull();
  });

  it('needs at least 30 bars', () => {
    expect(analyzeTechnicals(candles(ramp(20)), { symbol: 'X' })).toBeNull();
  });
});
