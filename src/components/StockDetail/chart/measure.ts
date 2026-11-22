/** Pure per-bar / per-range statistics shown in the chart HUDs. */
import type { Candle } from '../../../types/stock';
import type { RangeMeasurement } from './types';

/**
 * % change of a bar vs the previous bar's close. For the first bar the close before the range
 * (previousClose) is used when known; daily-NAV funds have no such value.
 */
export function barChangePercent(candles: readonly Candle[], idx: number, previousClose: number | null, isFund: boolean): number | null {
  const c = candles[idx];
  if (!c) return null;
  const prev = idx > 0 ? candles[idx - 1].close : !isFund ? previousClose : null;
  if (!prev || prev <= 0) return null;
  return ((c.close - prev) / prev) * 100;
}

/**
 * Statistics between two bars. The ends are normalised so start is always the earlier bar,
 * whichever order the user picked them in. `formatTime` receives epoch seconds.
 */
export function measureRange(
  candles: readonly Candle[],
  a: number,
  b: number,
  formatTime: (epochSeconds: number) => string,
): RangeMeasurement | null {
  if (!candles[a] || !candles[b]) return null;

  const minIdx = Math.min(a, b);
  const maxIdx = Math.max(a, b);
  const startCandle = candles[minIdx];
  const endCandle = candles[maxIdx];

  const startPrice = startCandle.close;
  const endPrice = endCandle.close;
  const diffPrice = endPrice - startPrice;
  const diffPercent = startPrice > 0 ? (diffPrice / startPrice) * 100 : 0;

  let high = -Infinity;
  let low = Infinity;
  let totalVolume = 0;
  for (let i = minIdx; i <= maxIdx; i++) {
    const c = candles[i];
    if (c.high > high) high = c.high;
    if (c.low < low) low = c.low;
    totalVolume += c.volume || 0;
  }

  return {
    startIdx: minIdx,
    endIdx: maxIdx,
    startDate: formatTime(startCandle.time),
    endDate: formatTime(endCandle.time),
    startPrice,
    endPrice,
    diffPrice,
    diffPercent,
    barCount: maxIdx - minIdx + 1,
    dayCount: Math.max(1, Math.round(Math.abs(endCandle.time - startCandle.time) / (60 * 60 * 24))),
    high,
    low,
    totalVolume,
    isPositive: diffPrice >= 0,
  };
}
