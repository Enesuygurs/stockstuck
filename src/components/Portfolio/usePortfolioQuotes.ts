import { useCallback, useEffect, useRef, useState } from 'react';
import { api, isAbortError } from '../../services/api';
import type { PortfolioPosition, StockQuote } from '../../types/stock';
import { validPrice } from './portfolioMath';

const QUOTE_REFRESH_MS = 15_000;
const FX_REFRESH_MS = 60_000;

export interface PortfolioQuotes {
  watchlistQuotes: Record<string, StockQuote>;
  portfolioQuotes: Record<string, StockQuote>;
  /** True until the first round of quotes for the current symbols has arrived. */
  loading: boolean;
}

/**
 * Live quotes for the active watchlist and the open positions, refreshed every 15 s.
 * A failed refresh keeps the last real quote for that symbol; symbols never fetched stay missing (no fake prices).
 */
export function usePortfolioQuotes(watchlist: string[], portfolio: PortfolioPosition[]): PortfolioQuotes {
  const [watchlistQuotes, setWatchlistQuotes] = useState<Record<string, StockQuote>>({});
  const [portfolioQuotes, setPortfolioQuotes] = useState<Record<string, StockQuote>>({});
  const [loading, setLoading] = useState<boolean>(true);

  const watchlistKey = watchlist.join('|');
  const portfolioSymbolsKey = portfolio.map((p) => p.symbol).join('|');
  const abortRef = useRef<AbortController | null>(null);

  const fetchQuotes = useCallback(async () => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    const wSyms = watchlistKey ? watchlistKey.split('|') : [];
    const pSyms = portfolioSymbolsKey ? portfolioSymbolsKey.split('|') : [];
    const unique = Array.from(new Set([...wSyms, ...pSyms]));

    const results = await Promise.all(
      unique.map(async (sym) => {
        try {
          return [sym, await api.getStockQuote(sym, { signal: ctrl.signal })] as const;
        } catch (e) {
          if (!isAbortError(e)) console.warn('Quote error:', sym, e);
          return [sym, null] as const;
        }
      }),
    );
    if (ctrl.signal.aborted) return;

    const fresh: Record<string, StockQuote | null> = Object.fromEntries(results);
    const keepLatest = (syms: string[], prev: Record<string, StockQuote>) => {
      const next: Record<string, StockQuote> = {};
      syms.forEach((s) => {
        const q = fresh[s] || prev[s];
        if (q) next[s] = q;
      });
      return next;
    };
    setWatchlistQuotes((prev) => keepLatest(wSyms, prev));
    setPortfolioQuotes((prev) => keepLatest(pSyms, prev));
    setLoading(false);
  }, [watchlistKey, portfolioSymbolsKey]);

  useEffect(() => {
    setLoading(true);
    fetchQuotes();
    const interval = setInterval(fetchQuotes, QUOTE_REFRESH_MS);
    return () => {
      clearInterval(interval);
      abortRef.current?.abort();
    };
  }, [fetchQuotes]);

  return { watchlistQuotes, portfolioQuotes, loading };
}

/** USD/TRY rate refreshed every minute; null until a real rate arrives (no invented fallback). */
export function useUsdTryRate(): number | null {
  const [usdTryRate, setUsdTryRate] = useState<number | null>(null);

  useEffect(() => {
    let ctrl: AbortController | null = null;
    const fetchFx = async () => {
      ctrl?.abort();
      const c = new AbortController();
      ctrl = c;
      try {
        const q = await api.getStockQuote('USDTRY=X', { signal: c.signal });
        if (!c.signal.aborted && validPrice(q?.price)) setUsdTryRate(q.price);
      } catch (e) {
        // Keep the last real rate (if any); never substitute a made-up one.
        if (!isAbortError(e)) console.warn('USD/TRY rate unavailable:', e);
      }
    };
    fetchFx();
    const interval = setInterval(fetchFx, FX_REFRESH_MS);
    return () => {
      clearInterval(interval);
      ctrl?.abort();
    };
  }, []);

  return usdTryRate;
}
