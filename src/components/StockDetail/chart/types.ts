/** Shared chart types. StockChart.tsx re-exports the public ones for existing importers. */

export type Timeframe = '1D' | '1W' | '1M' | '3M' | '6M' | 'YTD' | '1Y' | '5Y' | 'ALL';

export const TIMEFRAMES: Timeframe[] = ['1D', '1W', '1M', '3M', '6M', 'YTD', '1Y', '5Y', 'ALL'];

/** Same union as AppContext's ChartType, kept here so the pure modules do not import React context. */
export type ChartDrawType = 'candlestick' | 'line' | 'area';

export interface TimeframePerformance {
  timeframe: Timeframe;
  price: number;
  change: number;
  changePercent: number;
  label: string;
  isHovered: boolean;
}

export interface RangeMeasurement {
  startIdx: number;
  endIdx: number;
  startDate: string;
  endDate: string;
  startPrice: number;
  endPrice: number;
  diffPrice: number;
  diffPercent: number;
  barCount: number;
  dayCount: number;
  high: number;
  low: number;
  totalVolume: number;
  isPositive: boolean;
}

/** Inclusive bar index range. */
export interface BarRange {
  start: number;
  end: number;
}

/** Price formatter used by the HUDs: `ref` picks the decimals, `signed` adds a leading +. */
export type PriceFormatter = (value: number | null | undefined, ref?: number, signed?: boolean) => string;
