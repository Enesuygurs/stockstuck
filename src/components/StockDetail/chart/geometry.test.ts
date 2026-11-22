import { describe, it, expect } from 'vitest';
import {
  MIN_ZOOM_BARS,
  PAD,
  anchorFraction,
  barWidth,
  chartGeometry,
  panRange,
  priceExtent,
  priceScale,
  resolveDrawType,
  visibleRange,
  zoomAround,
} from './geometry';

const WIDTHS = [120, 320, 375, 800, 1366, 1920, 3840];
const RANGES: [number, number][] = [
  [0, 0],
  [0, 1],
  [0, 9],
  [5, 104],
  [100, 107],
  [0, 999],
  [0, 4999],
];

describe('chartGeometry', () => {
  it('round-trips every bar: indexForX(xForIndex(i)) === i across sizes and zoom ranges', () => {
    for (const width of WIDTHS) {
      for (const [start, end] of RANGES) {
        const geo = chartGeometry(width, start, end);
        for (let i = start; i <= end; i++) {
          expect(geo.indexForX(geo.xForIndex(i))).toBe(i);
        }
      }
    }
  });

  it('maps the whole slot of a bar (left edge to just before the right edge) to that bar', () => {
    const geo = chartGeometry(800, 10, 29);
    for (let i = 10; i <= 29; i++) {
      const left = PAD.left + (i - 10) * geo.slot;
      expect(geo.indexForX(left + 0.01)).toBe(i);
      expect(geo.indexForX(left + geo.slot - 0.01)).toBe(i);
    }
  });

  it('clamps positions outside the plot to the first / last visible bar', () => {
    const geo = chartGeometry(800, 10, 29);
    expect(geo.indexForX(-500)).toBe(10);
    expect(geo.indexForX(0)).toBe(10);
    expect(geo.indexForX(5000)).toBe(29);
  });

  it('keeps a positive slot even when the canvas is narrower than the paddings', () => {
    const geo = chartGeometry(10, 0, 49);
    expect(geo.plotWidth).toBe(1);
    expect(geo.slot).toBeGreaterThan(0);
    expect(geo.indexForX(geo.xForIndex(25))).toBe(25);
  });
});

describe('barWidth', () => {
  it('never exceeds its slot', () => {
    for (const slot of [0.05, 0.3, 0.5, 0.99, 1, 1.2, 1.39, 1.5, 2, 3, 7.5, 20, 120]) {
      expect(barWidth(slot)).toBeLessThanOrEqual(slot);
      expect(barWidth(slot)).toBeGreaterThan(0);
    }
  });

  it('never exceeds the slot of a real layout, for any bar count', () => {
    for (const width of WIDTHS) {
      for (const [start, end] of RANGES) {
        const { slot } = chartGeometry(width, start, end);
        expect(barWidth(slot)).toBeLessThanOrEqual(slot);
      }
    }
  });

  it('is at least 1px when the slot allows it, and 72% of a wide slot', () => {
    expect(barWidth(1.2)).toBe(1);
    expect(barWidth(10)).toBeCloseTo(7.2);
  });
});

describe('resolveDrawType', () => {
  it('switches candlesticks to a line below 2px per bar', () => {
    expect(resolveDrawType('candlestick', 1.99)).toBe('line');
    expect(resolveDrawType('candlestick', 0.2)).toBe('line');
    expect(resolveDrawType('candlestick', 2)).toBe('candlestick');
    expect(resolveDrawType('candlestick', 12)).toBe('candlestick');
  });

  it('leaves line and area charts alone', () => {
    expect(resolveDrawType('area', 0.5)).toBe('area');
    expect(resolveDrawType('line', 0.5)).toBe('line');
    expect(resolveDrawType('area', 10)).toBe('area');
  });

  it('applies to long series on a normal canvas (e.g. 5Y of daily bars)', () => {
    const { slot } = chartGeometry(800, 0, 1249);
    expect(resolveDrawType('candlestick', slot)).toBe('line');
  });
});

describe('visibleRange', () => {
  it('returns the zoom while it is inside the series', () => {
    expect(visibleRange(100, { start: 40, end: 99 })).toEqual({ start: 40, end: 99 });
  });

  it('falls back to the full series when the candle count shrinks below the zoom', () => {
    expect(visibleRange(50, { start: 40, end: 99 })).toEqual({ start: 0, end: 49 });
    expect(visibleRange(30, { start: 40, end: 45 })).toEqual({ start: 0, end: 29 });
  });

  it('ignores inverted or negative ranges and handles an empty series', () => {
    expect(visibleRange(10, { start: 6, end: 3 })).toEqual({ start: 0, end: 9 });
    expect(visibleRange(10, { start: -1, end: 3 })).toEqual({ start: 0, end: 9 });
    expect(visibleRange(10, null)).toEqual({ start: 0, end: 9 });
    expect(visibleRange(0, null)).toEqual({ start: 0, end: 0 });
  });

  it('always stays inside [0, count - 1]', () => {
    for (let count = 1; count <= 40; count++) {
      const r = visibleRange(count, { start: 12, end: 30 });
      expect(r.start).toBeGreaterThanOrEqual(0);
      expect(r.end).toBeLessThanOrEqual(count - 1);
      expect(r.start).toBeLessThanOrEqual(r.end);
    }
  });
});

describe('priceScale', () => {
  it('maps prices to y and back', () => {
    const s = priceScale(90, 110, 25, 400);
    for (const p of [85, 90, 100, 110, 115]) {
      expect(s.priceForY(s.yForPrice(p))).toBeCloseTo(p, 9);
    }
    // higher prices are drawn higher (smaller y), with 4% headroom inside the pane
    expect(s.yForPrice(110)).toBeLessThan(s.yForPrice(90));
    expect(s.yForPrice(s.max)).toBeCloseTo(25);
    expect(s.yForPrice(s.min)).toBeCloseTo(425);
    expect(s.yForPrice(110)).toBeGreaterThan(25);
    expect(s.yForPrice(90)).toBeLessThan(425);
  });

  it('scales a flat series without dividing by zero', () => {
    for (const price of [100, 0.000123, 0]) {
      const s = priceScale(price, price, 25, 400);
      expect(s.max).toBeGreaterThan(s.min);
      const y = s.yForPrice(price);
      expect(Number.isFinite(y)).toBe(true);
      expect(y).toBeCloseTo(225); // vertically centred
      expect(s.priceForY(y)).toBeCloseTo(price, 9);
    }
  });

  it('stays finite for a pane with no height', () => {
    const s = priceScale(1, 2, 25, 0);
    expect(Number.isFinite(s.yForPrice(1.5))).toBe(true);
    expect(Number.isFinite(s.priceForY(25))).toBe(true);
  });
});

describe('priceExtent', () => {
  it('returns the lowest low and highest high of the range only', () => {
    const bars = [
      { low: 1, high: 50 },
      { low: 5, high: 9 },
      { low: 4, high: 12 },
      { low: 0, high: 99 },
    ];
    expect(priceExtent(bars, 1, 2)).toEqual({ low: 4, high: 12 });
    expect(priceExtent(bars, 0, 3)).toEqual({ low: 0, high: 99 });
  });
});

describe('zoom and pan', () => {
  it('does nothing for series too short to zoom', () => {
    expect(zoomAround(MIN_ZOOM_BARS, null, 0.5, true)).toBeUndefined();
  });

  it('zooms in around the anchor and back out to the full series', () => {
    const zoomed = zoomAround(100, null, 1, true);
    expect(zoomed).toEqual({ start: 15, end: 99 });
    // 85 bars + 13 (15%) = 98: still zoomed; one more step reaches the full series
    const out = zoomAround(100, zoomed!, 0.5, false);
    // grows 6 left / 7 right -> 9..106, shifted back inside the series -> 2..99
    expect(out).toEqual({ start: 2, end: 99 });
    expect(zoomAround(100, out!, 0.5, false)).toBeNull();
  });

  it('never zooms below MIN_ZOOM_BARS', () => {
    let range = zoomAround(100, null, 0.5, true) ?? null;
    for (let i = 0; i < 50; i++) {
      const next = zoomAround(100, range, 0.5, true);
      if (next === undefined) break;
      range = next;
    }
    expect(range).not.toBeNull();
    expect(range!.end - range!.start + 1).toBeGreaterThanOrEqual(MIN_ZOOM_BARS);
  });

  it('treats a stale zoom (series shrank) as the full series', () => {
    expect(zoomAround(40, { start: 50, end: 90 }, 0, true)).toEqual({ start: 0, end: 33 });
  });

  it('pans without leaving the series or changing the window width', () => {
    const initial = { start: 20, end: 39 };
    expect(panRange(initial, 5, 100)).toEqual({ start: 25, end: 44 });
    expect(panRange(initial, -50, 100)).toEqual({ start: 0, end: 19 });
    expect(panRange(initial, 500, 100)).toEqual({ start: 80, end: 99 });
  });

  it('computes the wheel anchor inside the plot', () => {
    expect(anchorFraction(PAD.left, 800)).toBe(0);
    expect(anchorFraction(800 - PAD.right, 800)).toBe(1);
    expect(anchorFraction(-100, 800)).toBe(0);
    expect(anchorFraction(400, 50)).toBe(0.7);
  });
});
