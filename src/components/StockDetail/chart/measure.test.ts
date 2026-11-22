import { describe, it, expect } from 'vitest';
import type { Candle } from '../../../types/stock';
import { barChangePercent, measureRange } from './measure';

const DAY = 86400;
const bar = (i: number, close: number, extra: Partial<Candle> = {}): Candle => ({
  time: 1_700_000_000 + i * DAY,
  open: close,
  high: close + 1,
  low: close - 1,
  close,
  volume: 100,
  ...extra,
});

const candles = [bar(0, 100), bar(1, 110, { high: 130 }), bar(2, 90, { low: 80 }), bar(3, 120, { volume: null })];

describe('barChangePercent', () => {
  it('compares a bar with the previous bar close', () => {
    expect(barChangePercent(candles, 1, null, false)).toBeCloseTo(10);
    expect(barChangePercent(candles, 2, null, false)).toBeCloseTo(-18.1818, 3);
  });

  it('uses the previous close for the first bar, except for daily-NAV funds', () => {
    expect(barChangePercent(candles, 0, 80, false)).toBeCloseTo(25);
    expect(barChangePercent(candles, 0, 80, true)).toBeNull();
    expect(barChangePercent(candles, 0, null, false)).toBeNull();
    expect(barChangePercent(candles, 99, 80, false)).toBeNull();
  });
});

describe('measureRange', () => {
  const fmt = (sec: number) => `t${sec}`;

  it('normalises the ends so start is the earlier bar', () => {
    const forward = measureRange(candles, 0, 3, fmt)!;
    const backward = measureRange(candles, 3, 0, fmt)!;
    expect(backward).toEqual(forward);
    expect(forward.startIdx).toBe(0);
    expect(forward.endIdx).toBe(3);
    expect(forward.startDate).toBe(`t${candles[0].time}`);
  });

  it('computes change, span, extremes and volume', () => {
    const m = measureRange(candles, 0, 3, fmt)!;
    expect(m.diffPrice).toBe(20);
    expect(m.diffPercent).toBeCloseTo(20);
    expect(m.isPositive).toBe(true);
    expect(m.barCount).toBe(4);
    expect(m.dayCount).toBe(3);
    expect(m.high).toBe(130);
    expect(m.low).toBe(80);
    expect(m.totalVolume).toBe(300); // a null volume counts as 0
  });

  it('reports at least one day for a single bar and returns null for unknown bars', () => {
    const one = measureRange(candles, 2, 2, fmt)!;
    expect(one.dayCount).toBe(1);
    expect(one.barCount).toBe(1);
    expect(one.diffPrice).toBe(0);
    expect(measureRange(candles, 0, 10, fmt)).toBeNull();
  });
});
