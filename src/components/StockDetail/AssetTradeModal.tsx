import React from 'react';
import { useT } from '../../i18n';
import common from '../../i18n/locales/common';
import messages from '../../i18n/locales/stock';
import { PortfolioPosition, StockQuote } from '../../types/stock';
import { displaySymbol } from '../../utils/assetUrl';
import { formatPercent } from '../../utils/format';
import type { AssetFormatters } from './assetFormatters';
import type { TradeModalController } from './useTradeModal';
import { TradeAmountFields } from './TradeAmountFields';
import { TrendingDown, PlusCircle, Check, X, Banknote, Layers, AlertTriangle } from 'lucide-react';

interface AssetTradeModalProps {
  trade: TradeModalController;
  quote: StockQuote;
  currentHolding: PortfolioPosition | undefined;
  isFund: boolean;
  formatters: AssetFormatters;
}

/** Trade Execution Modal (BUY & SELL with fractional & cash amount support). */
export const AssetTradeModal: React.FC<AssetTradeModalProps> = ({ trade, quote, currentHolding, isFund, formatters }) => {
  const t = useT(messages);
  const tc = useT(common);
  const { unitPrice, money, fmtShares } = formatters;
  const {
    tradeMode,
    tradeInputType,
    setTradeInputType,
    numericShares,
    exceedsHolding,
    sellPnlEstimate,
    sellPnlPctEstimate,
    tradeSuccessMsg,
    tradeError,
    selectMode,
    closeTradeModal,
    handleExecuteTrade,
  } = trade;
  const isOwned = !!currentHolding && currentHolding.shares > 0;
  const unitLabel = t('unitLabel');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs" onClick={closeTradeModal}>
      <div
        className="w-full max-w-lg bg-[#131926] rounded-2xl p-6 shadow-2xl flex flex-col gap-4"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
      >
        {/* Modal Header & Mode Switcher */}
        <div className="flex items-center justify-between pb-3.5">
          <div className="flex items-center gap-2 bg-[#0c1018] p-1 rounded-xl">
            <button
              type="button"
              onClick={() => selectMode('BUY')}
              className={`px-5 py-1.5 rounded-lg text-xs font-black font-mono transition ${
                tradeMode === 'BUY' ? 'bg-emerald-600 text-white shadow-md' : 'text-slate-400 hover:text-white'
              }`}
            >
              {tc('buy')}
            </button>
            <button
              type="button"
              disabled={!isOwned}
              onClick={() => {
                if (isOwned) selectMode('SELL');
              }}
              className={`px-5 py-1.5 rounded-lg text-xs font-black font-mono transition ${
                !isOwned
                  ? 'opacity-40 cursor-not-allowed text-slate-500'
                  : tradeMode === 'SELL'
                    ? 'bg-rose-600 text-white shadow-md'
                    : 'text-slate-400 hover:text-white'
              }`}
            >
              {tc('sell')}
            </button>
          </div>

          <button
            onClick={closeTradeModal}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-white/5 transition"
            aria-label={tc('close')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Asset Info Card */}
        <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#0e1420]">
          <div>
            <span className="font-mono font-black text-white text-base block">{displaySymbol(quote.symbol)}</span>
            <span className="text-xs text-slate-400">{quote.trName || quote.shortName}</span>
          </div>
          <div className="text-right">
            <span className="font-mono font-black text-white text-lg block">{unitPrice(quote.price)}</span>
            <span className="text-[11px] text-slate-400">
              {isFund ? t('latestNav') : t('lastPrice')}
              {quote.stale ? t('staleSuffix') : ''}
            </span>
          </div>
        </div>

        {/* Owned Position Notice if in SELL mode */}
        {tradeMode === 'SELL' && currentHolding && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 flex flex-col gap-1 text-xs">
            <div className="flex items-center justify-between font-mono">
              <span className="text-slate-300 font-bold">{t('currentPosition')}</span>
              <span className="text-rose-300 font-black">
                {fmtShares(currentHolding.shares)} {unitLabel}
              </span>
            </div>
            <div className="flex items-center justify-between font-mono">
              <span className="text-slate-300 font-bold">{t('averageCost')}</span>
              <span className="text-slate-200">{unitPrice(currentHolding.avgBuyPrice)}</span>
            </div>
            <div className="flex items-center justify-between font-mono">
              <span className="text-slate-300 font-bold">{t('positionValue')}</span>
              <span className="text-white font-bold">{money(currentHolding.shares * quote.price)}</span>
            </div>
          </div>
        )}

        {/* Order Method Selector */}
        <div className="flex items-center justify-between bg-[#0c1018] p-1 rounded-xl text-xs font-mono font-bold">
          <button
            type="button"
            onClick={() => setTradeInputType('SHARES')}
            className={`flex-1 py-2 px-3 rounded-lg flex items-center justify-center gap-2 transition ${
              tradeInputType === 'SHARES' ? 'bg-[#182030] text-white shadow-sm font-black' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>{t('byQuantity')}</span>
          </button>
          <button
            type="button"
            onClick={() => setTradeInputType('CASH')}
            className={`flex-1 py-2 px-3 rounded-lg flex items-center justify-center gap-2 transition ${
              tradeInputType === 'CASH' ? 'bg-[#182030] text-white shadow-sm font-black' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Banknote className="w-3.5 h-3.5" />
            <span>{t('byAmount')}</span>
          </button>
        </div>

        <form onSubmit={handleExecuteTrade} className="flex flex-col gap-4">
          {/* PRIMARY INPUT: SHARES OR CASH */}
          <TradeAmountFields trade={trade} quote={quote} currentHolding={currentHolding} formatters={formatters} />

          {/* Sell-more-than-held / execution error */}
          {(exceedsHolding || tradeError) && !tradeSuccessMsg && (
            <div className="p-2.5 rounded-xl bg-rose-500/15 text-rose-300 text-xs font-bold flex items-center gap-2" role="alert">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{tradeError || t('exceedsHolding', { shares: fmtShares(currentHolding?.shares ?? 0) })}</span>
            </div>
          )}

          {/* Order Calculations Breakdown Summary */}
          <div className="bg-[#0c1018] p-3.5 rounded-xl flex flex-col gap-2 text-xs font-mono">
            <div className="flex justify-between items-center text-slate-400">
              <span className="font-sans">{t('unitPrice')}</span>
              <span className="font-mono font-bold text-slate-200">{unitPrice(quote.price)}</span>
            </div>

            <div className="flex justify-between items-center text-slate-400">
              <span className="font-sans">{t('tradeQuantity')}</span>
              <span className="font-mono font-black text-white">
                {fmtShares(numericShares)} {unitLabel}
              </span>
            </div>

            <div className="flex justify-between items-center pt-2">
              <span className="text-slate-300 font-sans font-bold">{t('tradeTotal')}</span>
              <span className="font-mono font-black text-white text-base">{money(numericShares * quote.price)}</span>
            </div>

            {tradeMode === 'SELL' && currentHolding && (
              <div className="flex justify-between items-center pt-2">
                <span className="text-slate-400 font-sans">{t('estimatedPnl')}</span>
                <span className={`font-mono font-black ${sellPnlEstimate >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {money(sellPnlEstimate, true)} ({formatPercent(sellPnlPctEstimate)})
                </span>
              </div>
            )}

            <div className="flex items-center gap-1.5 text-[10px] text-slate-500 font-sans mt-0.5">
              <span>{t('marketOrderNote')}</span>
            </div>
          </div>

          {/* Submit Button & Confirmation */}
          {tradeSuccessMsg ? (
            <div className="p-3.5 rounded-xl bg-emerald-500/20 text-emerald-400 font-bold text-center text-xs flex items-center justify-center gap-2 animate-pulse">
              <Check className="w-5 h-5" />
              <span>{tradeSuccessMsg}</span>
            </div>
          ) : (
            <button
              type="submit"
              disabled={numericShares <= 0 || exceedsHolding}
              className={`w-full py-3.5 rounded-xl text-white font-black text-sm font-mono transition flex items-center justify-center gap-2 shadow-lg disabled:opacity-40 disabled:cursor-not-allowed ${
                tradeMode === 'BUY'
                  ? 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-900/25'
                  : 'bg-rose-600 hover:bg-rose-500 shadow-rose-900/25'
              }`}
            >
              {tradeMode === 'BUY' ? (
                <>
                  <PlusCircle className="w-4 h-4" />
                  <span>
                    {numericShares > 0 ? t('buyShares', { shares: fmtShares(numericShares) }) : t('buyPlain')}
                    {numericShares > 0 ? ` (${money(numericShares * quote.price)})` : ''}
                  </span>
                </>
              ) : (
                <>
                  <TrendingDown className="w-4 h-4" />
                  <span>
                    {numericShares > 0 ? t('sellShares', { shares: fmtShares(numericShares) }) : t('sellPlain')}
                    {numericShares > 0 ? ` (${money(numericShares * quote.price)})` : ''}
                  </span>
                </>
              )}
            </button>
          )}
        </form>
      </div>
    </div>
  );
};
