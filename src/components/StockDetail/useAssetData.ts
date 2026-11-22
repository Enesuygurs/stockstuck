import { useState, useEffect } from 'react';
import { api, ApiError, isAbortError } from '../../services/api';
import { AssetType, StockQuote, TechnicalAnalysisData } from '../../types/stock';
import type { TimeframePerformance } from './StockChart';

/** State tagged with the symbol it belongs to, so a previous symbol's data is never rendered. */
interface Keyed<T> {
  key: string;
  data: T;
}

export interface QuoteError {
  message: string;
  notFound: boolean;
}

/**
 * Quote + technicals for one asset: initial fetch, then a 6s quote poll. Everything is aborted on
 * symbol change, and all state is keyed by `${symbol}|${type}` so stale data never leaks across assets.
 */
export function useAssetData(apiSymbol: string, routeType: AssetType | undefined) {
  const dataKey = `${apiSymbol}|${routeType ?? ''}`;

  const [quoteState, setQuoteState] = useState<Keyed<StockQuote> | null>(null);
  const [quoteErrorState, setQuoteErrorState] = useState<Keyed<QuoteError> | null>(null);
  const [techState, setTechState] = useState<Keyed<TechnicalAnalysisData> | null>(null);
  const [techErrorState, setTechErrorState] = useState<Keyed<string> | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [timeframePerf, setTimeframePerf] = useState<TimeframePerformance | null>(null);

  const quote = quoteState?.key === dataKey ? quoteState.data : null;
  const quoteError = quoteErrorState?.key === dataKey ? quoteErrorState.data : null;
  const technicals = techState?.key === dataKey ? techState.data : null;
  const techError = techErrorState?.key === dataKey ? techErrorState.data : null;
  const loading = !quote && !quoteError;
  const techLoading = !technicals && !techError;

  // Initial quote + technicals, then a 6s quote poll. Everything is aborted on symbol change.
  useEffect(() => {
    const key = dataKey;
    const ctrl = new AbortController();
    let pollCtrl: AbortController | null = null;

    setQuoteErrorState(null);
    setTechErrorState(null);
    setTimeframePerf(null);

    const intervalId = window.setInterval(() => {
      pollCtrl?.abort();
      const pc = new AbortController();
      pollCtrl = pc;
      api
        .getStockQuote(apiSymbol, { type: routeType, signal: pc.signal })
        .then((q) => {
          if (ctrl.signal.aborted || pc.signal.aborted) return;
          setQuoteState({ key, data: q });
          setQuoteErrorState(null);
        })
        .catch(() => {
          // keep the last good quote; the server flags stale data itself
        });
    }, 6000);

    api
      .getStockQuote(apiSymbol, { type: routeType, signal: ctrl.signal })
      .then((q) => {
        if (!ctrl.signal.aborted) setQuoteState({ key, data: q });
      })
      .catch((err) => {
        if (ctrl.signal.aborted || isAbortError(err)) return;
        const notFound = err instanceof ApiError && err.status === 404;
        setQuoteErrorState({ key, data: { message: err instanceof Error ? err.message : String(err), notFound } });
        if (notFound) window.clearInterval(intervalId);
      });

    api
      .getTechnicalAnalysis(apiSymbol, { type: routeType, signal: ctrl.signal })
      .then((t) => {
        if (!ctrl.signal.aborted) setTechState({ key, data: t });
      })
      .catch((err) => {
        if (ctrl.signal.aborted || isAbortError(err)) return;
        setTechErrorState({ key, data: err instanceof Error ? err.message : String(err) });
      });

    return () => {
      ctrl.abort();
      pollCtrl?.abort();
      window.clearInterval(intervalId);
    };
  }, [apiSymbol, routeType, reloadKey, dataKey]);

  const retry = () => setReloadKey((k) => k + 1);

  return { dataKey, quote, quoteError, technicals, techError, loading, techLoading, timeframePerf, setTimeframePerf, retry };
}
