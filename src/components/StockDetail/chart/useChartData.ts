import { useEffect, useState } from 'react';
import { api, isAbortError } from '../../../services/api';
import type { AssetType, Candle } from '../../../types/stock';
import type { Timeframe } from './types';

const TIMEFRAME_PARAMS: Record<Timeframe, { range: string; interval: string }> = {
  '1D': { range: '1d', interval: '5m' },
  '1W': { range: '5d', interval: '15m' },
  '1M': { range: '1mo', interval: '1d' },
  '3M': { range: '3mo', interval: '1d' },
  '6M': { range: '6mo', interval: '1d' },
  YTD: { range: 'ytd', interval: '1d' },
  '1Y': { range: '1y', interval: '1d' },
  '5Y': { range: '5y', interval: '1wk' },
  ALL: { range: 'max', interval: '1mo' },
};

const REFRESH_MS = 30000;
const EMPTY_CANDLES: Candle[] = [];

interface SeriesState {
  key: string;
  candles: Candle[];
  pricingType: 'DAILY_NAV' | 'REALTIME';
  previousClose: number | null;
  currency?: string;
}

/** Identifies one chart request; data stored under another key is never shown. */
export function chartRequestKey(symbol: string, type: AssetType | undefined, timeframe: Timeframe): string {
  return `${symbol}|${type ?? ''}|${timeframe}`;
}

/**
 * Chart candles for symbol/type/timeframe: initial load + 30s refresh. Each request is aborted
 * when the inputs change, and a failed refresh keeps the series that is already shown.
 */
export function useChartData(symbol: string, type: AssetType | undefined, timeframe: Timeframe) {
  const requestKey = chartRequestKey(symbol, type, timeframe);
  const [series, setSeries] = useState<SeriesState | null>(null);
  const [chartError, setChartError] = useState<{ key: string; message: string } | null>(null);

  useEffect(() => {
    const key = chartRequestKey(symbol, type, timeframe);
    const { range, interval } = TIMEFRAME_PARAMS[timeframe];
    let ctrl: AbortController | null = null;

    const load = (initial: boolean) => {
      ctrl?.abort();
      const c = new AbortController();
      ctrl = c;
      api
        .getChartData(symbol, range, interval, { type, signal: c.signal })
        .then((res) => {
          if (c.signal.aborted) return;
          setSeries({
            key,
            candles: Array.isArray(res.candles) ? res.candles : [],
            pricingType: res.pricingType === 'DAILY_NAV' ? 'DAILY_NAV' : 'REALTIME',
            previousClose: res.previousClose ?? res.meta?.chartPreviousClose ?? res.meta?.previousClose ?? null,
            currency: res.currency || res.meta?.currency || undefined,
          });
          setChartError(null);
        })
        .catch((err) => {
          if (c.signal.aborted || isAbortError(err)) return;
          console.warn('Failed to load chart:', err);
          // A failed refresh keeps the chart that is already shown for this key.
          if (initial) setChartError({ key, message: err instanceof Error ? err.message : String(err) });
        });
    };

    load(true);
    const intervalId = setInterval(() => load(false), REFRESH_MS);
    return () => {
      clearInterval(intervalId);
      ctrl?.abort();
    };
  }, [symbol, type, timeframe]);

  const isCurrent = series?.key === requestKey;
  const errorMessage = chartError?.key === requestKey ? chartError.message : null;
  return {
    requestKey,
    candles: isCurrent ? series.candles : EMPTY_CANDLES,
    errorMessage,
    isLoading: !isCurrent && !errorMessage,
    /** Daily-NAV series (TEFAS funds): one flat price per day, no volume. */
    isFund: isCurrent && series.pricingType === 'DAILY_NAV',
    previousClose: isCurrent ? series.previousClose : null,
    /** Currency reported by the chart response (undefined until loaded). */
    currency: isCurrent ? series.currency : undefined,
  };
}
