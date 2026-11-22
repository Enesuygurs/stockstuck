import React from 'react';
import { useT } from '../../i18n';
import messages from '../../i18n/locales/stock';
import { PortfolioPosition, StockQuote } from '../../types/stock';
import { currencySymbol, formatPrice } from '../../utils/format';
import type { AssetFormatters } from './assetFormatters';
import type { TradeModalController } from './useTradeModal';

interface TradeAmountFieldsProps {
  trade: TradeModalController;
  quote: StockQuote;
  currentHolding: PortfolioPosition | undefined;
  formatters: AssetFormatters;
}

/** Primary order input: share quantity (with -/+ and presets) or cash amount (with presets). */
export const TradeAmountFields: React.FC<TradeAmountFieldsProps> = ({ trade, quote, currentHolding, formatters }) => {
  const t = useT(messages);
  const { money, fmtShares } = formatters;
  const {
    tradeMode,
    tradeInputType,
    sharesInput,
    cashInput,
    numericShares,
    numericCash,
    exceedsHolding,
    handleSharesChange,
    handleCashChange,
    setPresetShares,
    setPresetCash,
    adjustShares,
  } = trade;
  const cur = quote.currency;
  const unitLabel = t('unitLabel');

  return tradeInputType === 'SHARES' ? (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <label className="text-xs text-slate-200 font-bold">{tradeMode === 'BUY' ? t('quantityToBuy') : t('quantityToSell')}</label>
        {tradeMode === 'SELL' && currentHolding && (
          <span className="text-[11px] text-slate-400 font-mono">
            {t('max')}: {fmtShares(currentHolding.shares)} {unitLabel}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => adjustShares(numericShares <= 0.1 ? -0.01 : numericShares <= 1 ? -0.1 : -1)}
          className="w-11 h-12 bg-[#182030] hover:bg-[#222c3f] text-white rounded-xl font-mono font-black text-xl transition active:scale-95"
        >
          -
        </button>
        <div className="flex-1 relative">
          <input
            type="text"
            inputMode="decimal"
            value={sharesInput}
            onChange={(e) => handleSharesChange(e.target.value)}
            placeholder="0.00"
            aria-invalid={exceedsHolding}
            className={`w-full bg-[#0c1018] hover:bg-[#111722] focus:bg-[#161d2b] rounded-xl px-4 py-3 font-mono text-center font-black text-xl outline-none transition-colors ${
              exceedsHolding ? 'text-rose-400' : 'text-white'
            }`}
            required
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-mono font-bold text-slate-500 uppercase">
            {unitLabel}
          </span>
        </div>
        <button
          type="button"
          onClick={() => adjustShares(numericShares < 0.1 ? 0.01 : numericShares < 1 ? 0.1 : 1)}
          className="w-11 h-12 bg-[#182030] hover:bg-[#222c3f] text-white rounded-xl font-mono font-black text-xl transition active:scale-95"
        >
          +
        </button>
      </div>

      {/* Equivalent Cash Display Subtitle */}
      <div className="flex items-center justify-between px-1 text-[11px] font-mono text-slate-400">
        <span>{t('approxValue')}</span>
        <span className="text-slate-200 font-bold">≈ {money(numericShares * quote.price)}</span>
      </div>

      {/* Quick Preset Chips for Shares */}
      {tradeMode === 'SELL' && currentHolding ? (
        <div className="grid grid-cols-4 gap-1.5 mt-1">
          {[0.25, 0.5, 0.75, 1.0].map((pct) => (
            <button
              key={pct}
              type="button"
              onClick={() => setPresetShares(Number((currentHolding.shares * pct).toFixed(6)))}
              className="py-1 px-2 rounded-lg bg-[#182030] hover:bg-[#222c3f] text-slate-300 font-mono text-xs font-bold transition active:scale-95"
            >
              {t('presetPercent', { pct: pct * 100 })}
            </button>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-6 gap-1.5 mt-1">
          {[0.05, 0.1, 0.5, 1, 5, 10].map((count) => (
            <button
              key={count}
              type="button"
              onClick={() => setPresetShares(count)}
              className="py-1 px-2 rounded-lg bg-[#182030] hover:bg-[#222c3f] text-slate-300 font-mono text-xs font-bold transition active:scale-95"
            >
              {count}
            </button>
          ))}
        </div>
      )}
    </div>
  ) : (
    /* CASH AMOUNT INPUT */
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <label className="text-xs text-slate-200 font-bold">{tradeMode === 'BUY' ? t('amountToInvest') : t('amountToSell')}</label>
        {tradeMode === 'SELL' && currentHolding && (
          <span className="text-[11px] text-slate-400 font-mono">
            {t('max')}: {money(currentHolding.shares * quote.price)}
          </span>
        )}
      </div>

      <div className="relative flex items-center">
        <div className="absolute left-4 font-mono font-black text-slate-400 text-lg">{currencySymbol(cur)}</div>
        <input
          type="text"
          inputMode="decimal"
          value={cashInput}
          onChange={(e) => handleCashChange(e.target.value)}
          placeholder="0.00"
          aria-invalid={exceedsHolding}
          className={`w-full bg-[#0c1018] hover:bg-[#111722] focus:bg-[#161d2b] rounded-xl px-10 py-3 font-mono text-center font-black text-xl outline-none transition-colors ${
            exceedsHolding ? 'text-rose-400' : 'text-white'
          }`}
          required
        />
      </div>

      {/* Calculated Fractional Lots Subtitle */}
      <div className="flex items-center justify-between px-1 text-[11px] font-mono text-slate-400">
        <span>{tradeMode === 'BUY' ? t('fractionalToBuy') : t('fractionalToSell')}</span>
        <span className="text-emerald-400 font-bold font-mono">
          ≈ {quote.price > 0 ? (numericCash / quote.price).toFixed(6) : '0.000000'} {unitLabel}
        </span>
      </div>

      {/* Quick Preset Chips for Cash Amount */}
      {tradeMode === 'SELL' && currentHolding ? (
        <div className="grid grid-cols-4 gap-1.5 mt-1">
          {[0.25, 0.5, 0.75, 1.0].map((pct) => (
            <button
              key={pct}
              type="button"
              onClick={() => {
                if (pct === 1.0) {
                  // exact full position (avoid rounding the cash amount above the holding)
                  setPresetShares(currentHolding.shares);
                  return;
                }
                const targetCash = currentHolding.shares * quote.price * pct;
                setPresetCash(Number(targetCash.toFixed(2)));
              }}
              className="py-1 px-2 rounded-lg bg-[#182030] hover:bg-[#222c3f] text-slate-300 font-mono text-xs font-bold transition active:scale-95"
            >
              {t('presetPercent', { pct: pct * 100 })}
            </button>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-4 gap-1.5 mt-1">
          {(cur === 'TRY' ? [250, 500, 1000, 5000] : [25, 50, 100, 500]).map((amount) => (
            <button
              key={amount}
              type="button"
              onClick={() => setPresetCash(amount)}
              className="py-1 px-2 rounded-lg bg-[#182030] hover:bg-[#222c3f] text-slate-300 font-mono text-xs font-bold transition active:scale-95"
            >
              {formatPrice(amount, cur, { decimals: 0 })}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
