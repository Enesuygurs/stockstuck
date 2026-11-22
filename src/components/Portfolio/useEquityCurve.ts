import { useEffect, useMemo, useState } from 'react';
import { api, isAbortError } from '../../services/api';
import type { PortfolioPosition, TradeHistoryItem } from '../../types/stock';
import { buildPriceHistory, replayEquityCurve, type EquityCurve, type PriceHistory, type UsdTryRate } from './portfolioMath';

export type EquityTimeframe = '1W' | '1M' | '6M' | '1Y';
export const EQUITY_TIMEFRAMES: readonly EquityTimeframe[] = ['1W', '1M', '6M', '1Y'];

const RANGE: Record<EquityTimeframe, string> = { '1W': '5d', '1M': '1mo', '6M': '6mo', '1Y': '1y' };

/**
 * P&L curve of the whole portfolio: 1) fetches daily closes for every symbol ever traded (only when the
 * symbol set or range changes), 2) replays the trade history over them (no refetch on FX ticks).
 */
export function useEquityCurve(
  portfolio: PortfolioPosition[],
  tradeHistory: TradeHistoryItem[],
  timeframe: EquityTimeframe,
  usdTryRate: UsdTryRate,
): EquityCurve & { loading: boolean } {
  const trackedSymbolsKey = useMemo(() => {
    const set = new Set<string>();
    portfolio.forEach((p) => set.add(p.symbol.toUpperCase()));
    tradeHistory.forEach((t) => set.add(t.symbol.toUpperCase()));
    return Array.from(set).filter(Boolean).sort().join('|');
  }, [portfolio, tradeHistory]);

  const [history, setHistory] = useState<PriceHistory | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  useEffect(() => {
    const syms = trackedSymbolsKey ? trackedSymbolsKey.split('|') : [];
    if (syms.length === 0) {
      setHistory(null);
      setLoading(false);
      return;
    }
    const ctrl = new AbortController();
    setLoading(true);

    Promise.all(
      syms.map((sym) =>
        api.getChartData(sym, RANGE[timeframe], '1d', { signal: ctrl.signal }).catch((e) => {
          if (isAbortError(e)) throw e;
          return null;
        }),
      ),
    )
      .then((results) => {
        if (ctrl.signal.aborted) return;
        setHistory(
          buildPriceHistory(
            syms,
            results.map((r) => r?.candles),
          ),
        );
      })
      .catch((err) => {
        if (!isAbortError(err)) console.warn('Equity curve fetch error:', err);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });

    return () => ctrl.abort();
  }, [trackedSymbolsKey, timeframe]);

  const curve = useMemo(
    () => replayEquityCurve({ history, trades: tradeHistory, positions: portfolio, usdTryRate }),
    [history, tradeHistory, portfolio, usdTryRate],
  );

  return { ...curve, loading };
}
