/**
 * Pure chart geometry: bar index <-> x, price <-> y, visible range, bar sizing and zoom/pan math.
 * No DOM or React here, so everything is unit-testable (geometry.test.ts).
 */
import type { BarRange, ChartDrawType } from './types';

/** Canvas paddings, shared by drawing and hit-testing. */
export const PAD = { top: 25, right: 70, bottom: 25, left: 15 } as const;

/** Fewest bars a zoom may show. */
export const MIN_ZOOM_BARS = 8;

/** Below this many pixels per bar a candle body is unreadable, so candlesticks are drawn as a line. */
export const MIN_CANDLE_SLOT = 2;

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * One mapping between bar index and x coordinate. Drawing and mouse hit-testing
 * both go through this so the crosshair always lands on the bar under the cursor.
 */
export function chartGeometry(width: number, start: number, end: number) {
  const count = Math.max(1, end - start + 1);
  const plotWidth = Math.max(1, width - PAD.left - PAD.right);
  const slot = plotWidth / count;
  return {
    start,
    end,
    slot,
    plotWidth,
    xForIndex: (idx: number) => PAD.left + (idx - start + 0.5) * slot,
    indexForX: (x: number) => clamp(start + Math.floor((x - PAD.left) / slot), start, end),
  };
}

export type ChartGeometry = ReturnType<typeof chartGeometry>;

/** Candle body / volume bar width: never wider than its slot, never thinner than 1px. */
export function barWidth(slot: number): number {
  return Math.min(slot, Math.max(1, slot * 0.72));
}

/** Candlesticks switch to a line when there are fewer than MIN_CANDLE_SLOT pixels per bar. */
export function resolveDrawType(chartType: ChartDrawType, slot: number): ChartDrawType {
  return chartType === 'candlestick' && slot < MIN_CANDLE_SLOT ? 'line' : chartType;
}

/** True when `range` is a usable zoom for a series of `count` bars. */
export function isRangeValid(range: BarRange | null | undefined, count: number): range is BarRange {
  return !!range && range.start >= 0 && range.end < count && range.start <= range.end;
}

/** Visible bar range; an out-of-bounds zoom (stale state after the series shrank) falls back to the full series. */
export function visibleRange(count: number, zoom: BarRange | null): BarRange {
  if (isRangeValid(zoom, count)) return zoom;
  return { start: 0, end: Math.max(0, count - 1) };
}

/** Heights of the main price pane and the optional volume / RSI panes below it. */
export function paneLayout(height: number, opts: { volume: boolean; rsi: boolean }) {
  const rsiHeight = opts.rsi ? 85 : 0;
  const volumeHeight = opts.volume ? 55 : 0;
  const mainHeight = height - PAD.top - PAD.bottom - rsiHeight - volumeHeight;
  return { rsiHeight, volumeHeight, mainHeight };
}

export interface PriceScale {
  /** Bottom of the axis (lowest low minus 4% headroom). */
  min: number;
  /** Top of the axis (highest high plus 4% headroom). */
  max: number;
  yForPrice: (price: number) => number;
  priceForY: (y: number) => number;
}

/**
 * Linear price axis for [low, high] drawn between `top` and `top + height`.
 * A flat series (low === high) still gets a non-zero span, so there is never a division by zero.
 */
export function priceScale(low: number, high: number, top: number, height: number): PriceScale {
  const range = high - low || Math.abs(high) * 0.01 || 1;
  const min = low - range * 0.04;
  const max = high + range * 0.04;
  const span = max - min;
  return {
    min,
    max,
    yForPrice: (price) => top + (1 - (price - min) / span) * height,
    priceForY: (y) => (height > 0 ? min + (1 - (y - top) / height) * span : min),
  };
}

/** Lowest low / highest high of the bars in [start, end]. */
export function priceExtent(bars: readonly { low: number; high: number }[], start: number, end: number) {
  let low = Infinity;
  let high = -Infinity;
  for (let i = start; i <= end; i++) {
    const b = bars[i];
    if (!b) continue;
    if (b.low < low) low = b.low;
    if (b.high > high) high = b.high;
  }
  return { low, high };
}

/** Horizontal position of x inside the plot as 0..1 (0.7 when the canvas has no plot width yet). */
export function anchorFraction(x: number, width: number): number {
  const plotWidth = width - PAD.left - PAD.right;
  return plotWidth > 0 ? clamp((x - PAD.left) / plotWidth, 0, 1) : 0.7;
}

/**
 * One wheel step of zoom around `anchor` (0..1 across the plot).
 * Returns the new range, `null` to show the whole series, or `undefined` to leave the zoom unchanged.
 */
export function zoomAround(total: number, current: BarRange | null, anchor: number, zoomIn: boolean): BarRange | null | undefined {
  if (total < MIN_ZOOM_BARS + 1) return undefined;

  const valid = isRangeValid(current, total);
  const currentStart = valid ? current.start : 0;
  const currentEnd = valid ? current.end : total - 1;
  const currentCount = currentEnd - currentStart + 1;

  const step = Math.max(2, Math.round(currentCount * 0.15));
  const newCount = clamp(zoomIn ? currentCount - step : currentCount + step, MIN_ZOOM_BARS, total);
  if (newCount >= total) return null;

  const diff = currentCount - newCount;
  const leftShift = Math.round(diff * anchor);
  const rightShift = diff - leftShift;

  let newStart = currentStart + leftShift;
  let newEnd = currentEnd - rightShift;

  if (newStart < 0) {
    newEnd = Math.min(total - 1, newEnd - newStart);
    newStart = 0;
  }
  if (newEnd >= total) {
    newStart = Math.max(0, newStart - (newEnd - (total - 1)));
    newEnd = total - 1;
  }

  if (newEnd - newStart + 1 < MIN_ZOOM_BARS) return undefined;
  return { start: newStart, end: newEnd };
}

/** Shifts a zoom window by `deltaBars`, keeping its width and staying inside [0, total - 1]. */
export function panRange(initial: BarRange, deltaBars: number, total: number): BarRange {
  const count = initial.end - initial.start + 1;
  let start = initial.start + deltaBars;
  let end = initial.end + deltaBars;
  if (start < 0) {
    start = 0;
    end = count - 1;
  } else if (end >= total) {
    end = total - 1;
    start = total - count;
  }
  return { start, end };
}
