import React from 'react';
import { useApp } from '../../context/AppContext';
import { useT } from '../../i18n';
import common from '../../i18n/locales/common';
import messages from '../../i18n/locales/stock';
import { PortfolioPosition, StockQuote } from '../../types/stock';
import { displaySymbol } from '../../utils/assetUrl';
import { formatPercent, formatPrice } from '../../utils/format';
import type { TimeframePerformance } from './StockChart';
import type { AssetFormatters } from './assetFormatters';
import type { TradeMode } from './useTradeModal';
import { Star, Bell, TrendingUp, TrendingDown, PlusCircle, Scale, AlertTriangle } from 'lucide-react';

interface AssetHeaderProps {
  apiSymbol: string;
  quote: StockQuote | null;
  /** Quote failed and there is nothing to show. */
  showError: boolean;
  errorTitle: string;
  timeframePerf: TimeframePerformance | null;
  currentHolding: PortfolioPosition | undefined;
  isFund: boolean;
  formatters: AssetFormatters;
  onTrade: (mode: TradeMode) => void;
}

/** Hero header: symbol, live price / change (or the selected chart range), stale + holding badges and actions. */
export const AssetHeader: React.FC<AssetHeaderProps> = ({
  apiSymbol,
  quote,
  showError,
  errorTitle,
  timeframePerf,
  currentHolding,
  isFund,
  formatters,
  onTrade,
}) => {
  const { toggleWatchlist, isInWatchlist, addCompareStock, alerts, openAlerts } = useApp();
  const t = useT(messages);
  const tc = useT(common);
  const { unitPrice, fmtShares } = formatters;

  const cur = quote?.currency;
  const isOwned = !!currentHolding && currentHolding.shares > 0;
  const isBist = apiSymbol.endsWith('.IS');

  // Dynamic price & change values based on selected timeframe or hovered candle
  const isTimeframeActive = !!quote && !!timeframePerf && (timeframePerf.timeframe !== '1D' || timeframePerf.isHovered);
  const displayPrice = isTimeframeActive ? timeframePerf!.price : (quote?.price ?? null);
  const displayChangePct: number | null = isTimeframeActive ? timeframePerf!.changePercent : (quote?.changePercent ?? null);
  const hasChange = displayChangePct !== null && Number.isFinite(displayChangePct);
  const isPositive = (displayChangePct ?? 0) >= 0;

  const hasActiveAlert = alerts.some((a) => a.symbol === apiSymbol && a.isActive);
  const shortSymbol = displaySymbol(quote?.symbol || apiSymbol);

  return (
    <div className="bg-[#101520] rounded-2xl px-5 py-4 sm:px-6 sm:py-4.5 flex flex-col xl:flex-row items-start xl:items-center justify-between gap-5 shadow-lg">
      {/* Left: Ticker Avatar & Name & Live Price */}
      <div className="flex flex-wrap items-center gap-4 sm:gap-6">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-[#141b27] flex items-center justify-center font-mono font-black text-base text-emerald-400 shadow-sm shrink-0">
            {shortSymbol}
          </div>

          <div className="flex flex-col justify-center">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-black text-white font-mono tracking-tight leading-none">{shortSymbol}</h1>

              {/* Holding Badge */}
              {isOwned && (
                <div className="flex items-center gap-2 text-xs font-mono font-bold px-3 py-1 rounded-md bg-emerald-500/15 text-emerald-300 leading-tight">
                  <span>
                    {t('holding')}: <strong className="text-white font-black">{fmtShares(currentHolding.shares)}</strong>
                  </span>
                  <span className="text-emerald-500/60">•</span>
                  <span>
                    {t('avgCost')}:{' '}
                    <strong className="text-white font-black">
                      {formatPrice(currentHolding.avgBuyPrice, cur ?? currentHolding.currency, { isFund })}
                    </strong>
                  </span>
                </div>
              )}
            </div>

            <p className="text-xs font-mono font-bold text-slate-400 mt-1 leading-tight tracking-wide uppercase">
              {quote?.exchange || (quote?.category === 'TEFAS' ? 'TEFAS' : quote && isBist ? 'BIST' : '')}
            </p>
          </div>
        </div>

        {/* Elegant vertical divider */}
        <div className="hidden sm:block w-px h-10 bg-white/[0.08] self-center shrink-0" />

        {/* Live Price & Change */}
        <div className="flex items-center pl-0">
          <div className="flex flex-col items-start justify-center">
            {showError ? (
              <span className="flex items-center gap-2 text-lg sm:text-xl font-black text-rose-400 leading-none">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                {errorTitle}
              </span>
            ) : (
              <span className="text-2xl sm:text-3xl font-black text-white font-mono tracking-tight leading-none">
                {quote ? unitPrice(displayPrice) : '...'}
              </span>
            )}

            {!showError && (
              <div className="flex items-center gap-2 font-mono text-xs sm:text-sm font-bold mt-1">
                <span
                  className={`flex items-center gap-1 ${!hasChange ? 'text-slate-400' : isPositive ? 'text-emerald-400' : 'text-rose-400'}`}
                >
                  {quote &&
                    hasChange &&
                    (isPositive ? <TrendingUp className="w-3.5 h-3.5 inline" /> : <TrendingDown className="w-3.5 h-3.5 inline" />)}
                  <span>{quote ? formatPercent(displayChangePct) : '-'}</span>
                </span>
                {quote?.stale && (
                  <span
                    className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px] font-sans font-bold"
                    title={t('staleTitle')}
                  >
                    {t('staleBadge')}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Right: Buy/Sell Actions & Watchlist */}
      <div className="flex items-center gap-2.5 sm:gap-3 w-full xl:w-auto justify-end">
        {/* Favorite Button */}
        <button
          onClick={() => toggleWatchlist(apiSymbol)}
          className={`h-11 w-11 rounded-xl transition flex items-center justify-center shrink-0 shadow-sm ${
            isInWatchlist(apiSymbol) ? 'bg-amber-500/20 text-amber-400' : 'bg-[#182030] hover:bg-[#222d42] text-slate-300 hover:text-white'
          }`}
          title={isInWatchlist(apiSymbol) ? t('watchlistRemove') : t('watchlistAdd')}
          aria-label={t('watchlistAria')}
        >
          <Star className={`w-5 h-5 shrink-0 ${isInWatchlist(apiSymbol) ? 'fill-amber-400 text-amber-400' : ''}`} />
        </button>

        {/* Alarm Button */}
        <button
          onClick={() => openAlerts(apiSymbol)}
          className={`h-11 w-11 rounded-xl transition flex items-center justify-center shrink-0 shadow-sm relative ${
            hasActiveAlert ? 'bg-cyan-500/20 text-cyan-400' : 'bg-[#182030] hover:bg-[#222d42] text-slate-300 hover:text-white'
          }`}
          title={hasActiveAlert ? t('alertActive') : t('alertSet')}
          aria-label={t('alertAria')}
        >
          <Bell className={`w-5 h-5 shrink-0 ${hasActiveAlert ? 'fill-cyan-400 text-cyan-400' : ''}`} />
          {hasActiveAlert && <span className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full bg-cyan-400 ring-2 ring-[#101520]" />}
        </button>

        {/* Compare Button */}
        <button
          onClick={() => addCompareStock(apiSymbol)}
          className="h-11 px-5 sm:px-6 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-black text-sm font-sans flex items-center justify-center gap-2 transition shadow-lg shadow-amber-950/30 active:scale-95 shrink-0"
          title={t('compareTitle')}
        >
          <Scale className="w-4 h-4 stroke-[2.5] text-white shrink-0" />
          <span className="select-none tracking-wide">{t('compare')}</span>
        </button>

        {/* AL & SAT Buttons */}
        {isOwned ? (
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => onTrade('BUY')}
              disabled={!quote}
              className="h-11 px-5 sm:px-6 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm font-sans flex items-center justify-center gap-2 transition shadow-lg shadow-emerald-950/30 active:scale-95 shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <PlusCircle className="w-4 h-4 stroke-[2.5] text-white shrink-0" />
              <span className="select-none tracking-wider">{tc('buy')}</span>
            </button>
            <button
              onClick={() => onTrade('SELL')}
              disabled={!quote}
              className="h-11 px-5 sm:px-6 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-sm font-sans flex items-center justify-center gap-2 transition shadow-lg shadow-rose-950/30 active:scale-95 shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <TrendingDown className="w-4 h-4 stroke-[2.5] text-white shrink-0" />
              <span className="select-none tracking-wider">{tc('sell')}</span>
            </button>
          </div>
        ) : (
          <button
            onClick={() => onTrade('BUY')}
            disabled={!quote}
            className="h-11 px-6 sm:px-7 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-sm font-sans flex items-center justify-center gap-2 transition shadow-lg shadow-emerald-950/30 active:scale-95 shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <PlusCircle className="w-4 h-4 stroke-[2.5] text-white shrink-0" />
            <span className="select-none tracking-wider">{tc('buy')}</span>
          </button>
        )}
      </div>
    </div>
  );
};
