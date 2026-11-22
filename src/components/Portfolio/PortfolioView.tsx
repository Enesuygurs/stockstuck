import React, { useCallback, useMemo, useState } from 'react';
import { Briefcase, Plus } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useT } from '../../i18n';
import messages from '../../i18n/locales/portfolio';
import { AllocationBar } from './AllocationBar';
import { EquityCurveChart } from './EquityCurveChart';
import { computePortfolioStats, currencyOf } from './portfolioMath';
import { PositionsTable } from './PositionsTable';
import { SummaryCards } from './SummaryCards';
import { TradeHistoryTable } from './TradeHistoryTable';
import { TradeModal } from './TradeModal';
import type { TradeMode } from './tradeOrder';
import { usePortfolioQuotes, useUsdTryRate } from './usePortfolioQuotes';
import { WatchlistPanel } from './WatchlistPanel';

interface TradeRequest {
  symbol?: string;
  mode: TradeMode;
}

/** Portfolio page: KPI cards, P&L curve, allocation, open positions, trade history and watchlists. */
export const PortfolioView: React.FC = () => {
  const { watchlist, portfolio, tradeHistory } = useApp();
  const t = useT(messages);

  const { watchlistQuotes, portfolioQuotes, loading } = usePortfolioQuotes(watchlist, portfolio);
  const usdTryRate = useUsdTryRate();

  const stats = useMemo(
    () => computePortfolioStats(portfolio, tradeHistory, portfolioQuotes, usdTryRate),
    [portfolio, tradeHistory, portfolioQuotes, usdTryRate],
  );
  const hasUsdActivity = useMemo(
    () => portfolio.some((p) => currencyOf(p) === 'USD') || tradeHistory.some((tr) => currencyOf(tr) === 'USD'),
    [portfolio, tradeHistory],
  );

  // The trade form is mounted only while a request is open, so each open starts from a clean state.
  const [tradeRequest, setTradeRequest] = useState<TradeRequest | null>(null);
  const openTrade = useCallback((symbol?: string, mode: TradeMode = 'BUY') => setTradeRequest({ symbol, mode }), []);
  const closeTrade = useCallback(() => setTradeRequest(null), []);
  const knownQuote = useCallback((sym: string) => portfolioQuotes[sym] || watchlistQuotes[sym], [portfolioQuotes, watchlistQuotes]);

  return (
    <div className="w-full max-w-[1720px] mx-auto px-4 sm:px-6 py-6 flex flex-col gap-6">
      {/* Header & actions */}
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3.5 bg-[#101520] px-5 py-3.5 rounded-2xl shadow-lg">
        <div className="flex items-center gap-3">
          <Briefcase className="w-6 h-6 text-emerald-400 shrink-0" />
          <div className="flex flex-col justify-center">
            <h1 className="text-lg sm:text-xl font-black text-white tracking-tight leading-none">{t('pageTitle')}</h1>
            <p className="text-xs text-slate-400 mt-1 font-medium leading-tight">{t('pageSubtitle')}</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => openTrade(undefined, 'BUY')}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition shadow-md shadow-emerald-900/30"
          >
            <Plus className="w-4 h-4" />
            <span>{t('addPosition')}</span>
          </button>
        </div>
      </div>

      <SummaryCards stats={stats} />

      {/* P&L curve (7 cols) + allocation (5 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <EquityCurveChart usdTryRate={usdTryRate} hasUsdActivity={hasUsdActivity} />
        <AllocationBar
          positions={stats.positions}
          unifiedWeights={stats.unifiedWeights}
          hasUsdActivity={hasUsdActivity}
          loading={loading}
        />
      </div>

      <PositionsTable positions={stats.positions} unifiedWeights={stats.unifiedWeights} loading={loading} onTrade={openTrade} />

      <TradeHistoryTable />

      <WatchlistPanel quotes={watchlistQuotes} loading={loading} />

      {tradeRequest && (
        <TradeModal initialSymbol={tradeRequest.symbol} initialMode={tradeRequest.mode} knownQuote={knownQuote} onClose={closeTrade} />
      )}
    </div>
  );
};
