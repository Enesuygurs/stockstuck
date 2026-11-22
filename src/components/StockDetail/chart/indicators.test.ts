import { describe, it, expect } from 'vitest';
import { bollingerSeries, rsiSeries, smaSeries } from './indicators';

describe('smaSeries', () => {
  it('matches hand-computed averages', () => {
    expect(smaSeries([1, 2, 3, 4, 5], 3)).toEqual([null, null, 2, 3, 4]);
    expect(smaSeries([10, 20, 30, 40], 2)).toEqual([null, 15, 25, 35]);
    expect(smaSeries([7, 7, 7], 1)).toEqual([7, 7, 7]);
  });

  it('is all null when the series is shorter than the period', () => {
    expect(smaSeries([1, 2, 3], 5)).toEqual([null, null, null]);
    expect(smaSeries([], 20)).toEqual([]);
  });

  it('agrees with a naive window average on a long series (no drift in the running sum)', () => {
    const values = Array.from({ length: 300 }, (_, i) => 100 + Math.sin(i / 7) * 10 + i * 0.05);
    const sma = smaSeries(values, 20);
    for (let i = 19; i < values.length; i++) {
      const naive = values.slice(i - 19, i + 1).reduce((a, b) => a + b, 0) / 20;
      expect(sma[i]).toBeCloseTo(naive, 9);
    }
  });
});

describe('bollingerSeries', () => {
  it('matches hand-computed bands (population standard deviation)', () => {
    const bands = bollingerSeries([1, 2, 3, 4, 5], 3, 2);
    expect(bands[0]).toBeNull();
    expect(bands[1]).toBeNull();
    // window [1,2,3]: mean 2, variance 2/3
    const sd = Math.sqrt(2 / 3);
    expect(bands[2]!.middle).toBeCloseTo(2);
    expect(bands[2]!.upper).toBeCloseTo(2 + 2 * sd);
    expect(bands[2]!.lower).toBeCloseTo(2 - 2 * sd);
    expect(bands[4]!.middle).toBeCloseTo(4);
  });

  it('uses period 20 and 2 standard deviations by default', () => {
    const values = Array.from({ length: 20 }, (_, i) => i + 1); // 1..20
    const last = bollingerSeries(values)[19]!;
    const sd = Math.sqrt(399 / 12); // population variance of 1..n is (n² - 1) / 12
    expect(last.middle).toBeCloseTo(10.5);
    expect(last.upper).toBeCloseTo(10.5 + 2 * sd);
    expect(last.lower).toBeCloseTo(10.5 - 2 * sd);
    expect(bollingerSeries(values)[18]).toBeNull();
  });

  it('collapses to the price on a flat series', () => {
    const last = bollingerSeries(new Array(25).fill(42))[24]!;
    expect(last).toEqual({ upper: 42, middle: 42, lower: 42 });
  });
});

describe('rsiSeries', () => {
  it('matches a hand-computed Wilder RSI', () => {
    // period 2: first window +1 / -1 -> avgGain 0.5, avgLoss 0.5 -> RSI 50;
    // next +1 -> avgGain 0.75, avgLoss 0.25 -> RS 3 -> RSI 75
    const rsi = rsiSeries([1, 2, 1, 2], 2);
    expect(rsi[0]).toBeNull();
    expect(rsi[1]).toBeNull();
    expect(rsi[2]).toBeCloseTo(50);
    expect(rsi[3]).toBeCloseTo(75);
  });

  it('is 100 without losses and null until enough history exists', () => {
    const rsi = rsiSeries(
      Array.from({ length: 20 }, (_, i) => i),
      14,
    );
    expect(rsi.slice(0, 14).every((v) => v === null)).toBe(true);
    expect(rsi[14]).toBe(100);
    expect(rsi[19]).toBe(100);
    expect(rsiSeries([1, 2, 3], 14)).toEqual([null, null, null]);
  });
});
