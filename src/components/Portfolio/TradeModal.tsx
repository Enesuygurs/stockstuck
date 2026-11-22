import React from 'react';
import { AlertCircle, Banknote, Check, CheckCircle2, Layers, Loader2, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useT, type Language, type TFunction } from '../../i18n';
import common from '../../i18n/locales/common';
import messages from '../../i18n/locales/portfolio';
import type { StockQuote } from '../../types/stock';
import { displaySymbol } from '../../utils/assetUrl';
import { currencySymbol, formatPrice } from '../../utils/format';
import { currencyOf, todayStr } from './portfolioMath';
import { estimateRealizedPnl, type TradeMode } from './tradeOrder';
import { formatShares, pnlColor } from './portfolioUi';
import { useTradeForm, type TradeForm, type TradeIssue, type TradeSuccess } from './useTradeForm';

type PT = TFunction<Extract<keyof (typeof messages)['tr'], string>>;

const INPUT =
  'w-full bg-[#0c1018] hover:bg-[#111722] focus:bg-[#161d2b] rounded-xl px-4 py-3 text-white font-mono outline-none transition-colors';
const LABEL = 'text-xs font-semibold text-slate-300 uppercase tracking-wider';
const CHIP = 'py-1 px-2 rounded-lg bg-[#182030] hover:bg-[#222c3f] text-slate-300 font-mono text-xs font-bold transition';

function issueMessage(issue: TradeIssue, t: PT, language: Language): string {
  switch (issue.code) {
    case 'needVerifiedAsset':
      return t('errNeedVerifiedAsset');
    case 'noPosition':
      return t('errNoPosition');
    case 'saleFailed':
      return t('errSaleFailed');
    case 'noPositionToSell':
      return t('errNoPositionToSell');
    case 'invalidPrice':
      return t('errInvalidPrice');
    case 'invalidQuantity':
      return t('errInvalidQuantity');
    case 'exceedsHolding':
      return t('errExceedsHolding', { shares: formatShares(issue.held, language) });
    case 'missingDate':
      return t('errMissingDate');
    case 'futureDate':
      return t('errFutureDate');
  }
}

function successMessage(s: TradeSuccess, t: PT, language: Language): string {
  const vars = {
    shares: formatShares(s.shares, language),
    symbol: displaySymbol(s.symbol),
    total: formatPrice(s.total, s.currency, { decimals: 2 }),
  };
  if (s.mode === 'BUY') return t('buySuccess', vars);
  return t('sellSuccess', { ...vars, pnl: formatPrice(s.realizedPnl ?? 0, s.currency, { decimals: 2, signed: true }) });
}

export interface TradeModalProps {
  initialSymbol?: string;
  initialMode: TradeMode;
  knownQuote: (symbol: string) => StockQuote | undefined;
  onClose: () => void;
}

/** Buy / sell form (by quantity or by amount, fractional shares allowed). Mount only while open. */
export const TradeModal: React.FC<TradeModalProps> = (props) => {
  const f = useTradeForm(props);
  const { language } = useApp();
  const t = useT(messages);
  const tc = useT(common);
  const shownIssue = f.error || f.validation;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs" onClick={f.close}>
      <div
        role="dialog"
        aria-modal="true"
        className="w-full max-w-lg max-h-[calc(100vh-2rem)] overflow-y-auto bg-[#131926] rounded-2xl p-6 shadow-2xl flex flex-col gap-4"
        onClick={(e) => e.stopPropagation()}
      >
        {/* BUY / SELL switcher */}
        <div className="flex items-center justify-between pb-3.5">
          <div className="flex items-center gap-2 bg-[#0c1018] p-1 rounded-xl">
            <button
              type="button"
              onClick={() => f.setMode('BUY')}
              className={`px-5 py-1.5 rounded-lg text-xs font-black font-mono transition ${
                f.mode === 'BUY' ? 'bg-emerald-600 text-white shadow-md' : 'text-slate-400 hover:text-white'
              }`}
            >
              {tc('buy')}
            </button>
            <button
              type="button"
              disabled={!f.position}
              title={!f.position ? t('noPositionInAsset') : undefined}
              onClick={() => f.setMode('SELL')}
              className={`px-5 py-1.5 rounded-lg text-xs font-black font-mono transition disabled:opacity-40 disabled:cursor-not-allowed ${
                f.mode === 'SELL' ? 'bg-rose-600 text-white shadow-md' : 'text-slate-400 hover:text-white disabled:hover:text-slate-400'
              }`}
            >
              {tc('sell')}
            </button>
          </div>

          <button
            type="button"
            onClick={f.close}
            aria-label={tc('close')}
            className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-white/5 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Quantity or amount */}
        <div className="flex items-center justify-between bg-[#0c1018] p-1 rounded-xl text-xs font-mono font-bold">
          {(
            [
              ['SHARES', <Layers key="i" className="w-3.5 h-3.5" />, t('byQuantity')],
              ['CASH', <Banknote key="i" className="w-3.5 h-3.5" />, t('byAmount')],
            ] as const
          ).map(([type, icon, label]) => (
            <button
              key={type}
              type="button"
              onClick={() => f.switchInputType(type)}
              className={`flex-1 py-2 px-3 rounded-lg flex items-center justify-center gap-2 transition ${
                f.inputType === type ? 'bg-[#182030] text-white shadow-sm font-black' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {icon}
              <span>{label}</span>
            </button>
          ))}
        </div>

        <form onSubmit={f.submit} className="flex flex-col gap-4">
          <SymbolField f={f} />
          <QuantityFields f={f} />

          {/* Trade date */}
          <div className="flex flex-col gap-1.5">
            <label className={LABEL}>{t('tradeDate')}</label>
            <input type="date" value={f.date} max={todayStr()} onChange={(e) => f.setDate(e.target.value)} className={`${INPUT} text-sm`} />
          </div>

          {/* Totals & estimated realized P&L */}
          <div className="bg-[#0c1018] p-4 rounded-xl flex flex-col gap-2 text-xs font-mono">
            <div className="flex items-center justify-between">
              <span className="text-slate-400 font-sans">{t('orderQuantity')}</span>
              <span className="font-mono font-black text-white">
                {t('sharesQty', { shares: formatShares(f.shares > 0 ? f.shares : 0, language) })}
              </span>
            </div>
            <div className="flex items-center justify-between pt-1">
              <span className="text-slate-400 font-sans">{t('orderTotal')}</span>
              <span className="font-mono font-black text-base text-white">{formatPrice(f.total, f.currency, { decimals: 2 })}</span>
            </div>
            {f.mode === 'SELL' &&
              f.position &&
              f.priceValid &&
              f.shares > 0 &&
              (() => {
                const estPnl = estimateRealizedPnl(f.position, f.shares, f.price);
                return (
                  <div className="flex items-center justify-between pt-1.5">
                    <span className="text-slate-400 font-sans">{t('estRealizedPnl')}</span>
                    <span className={`font-black ${pnlColor(estPnl)}`}>
                      {formatPrice(estPnl, currencyOf(f.position), { decimals: 2, signed: true })}
                    </span>
                  </div>
                );
              })()}
          </div>

          {!f.success && shownIssue && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-500/10 text-rose-300 text-xs">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{issueMessage(shownIssue, t, language)}</span>
            </div>
          )}

          {f.success ? (
            <div className="p-3.5 rounded-xl bg-emerald-500/20 text-emerald-400 font-bold text-center text-xs flex items-center justify-center gap-2 animate-pulse">
              <Check className="w-5 h-5" />
              <span>{successMessage(f.success, t, language)}</span>
            </div>
          ) : (
            <button
              type="submit"
              disabled={!f.canSubmit}
              className={`w-full py-3.5 rounded-xl text-white font-black text-sm font-mono transition shadow-lg flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed ${
                f.validated === false
                  ? 'bg-rose-900/50 text-rose-300 cursor-not-allowed'
                  : f.mode === 'BUY'
                    ? 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-900/30'
                    : 'bg-rose-600 hover:bg-rose-500 shadow-rose-900/30'
              }`}
            >
              {f.isValidating ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>{t('checkingAsset')}</span>
                </>
              ) : f.validated === false ? (
                <>
                  <AlertCircle className="w-5 h-5" />
                  <span>{t('invalidAssetCannotTrade')}</span>
                </>
              ) : (
                <>
                  <Check className="w-5 h-5" />
                  <span>{f.mode === 'BUY' ? t('submitBuy') : t('submitSell')}</span>
                </>
              )}
            </button>
          )}
        </form>
      </div>
    </div>
  );
};

/** Symbol input with autocomplete and live verification status. */
const SymbolField: React.FC<{ f: TradeForm }> = ({ f }) => {
  const t = useT(messages);
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between">
        <label className={LABEL}>{t('assetCode')}</label>
        {f.isValidating ? (
          <span className="flex items-center gap-1 text-[11px] text-amber-400 font-mono">
            <Loader2 className="w-3 h-3 animate-spin" />
            {t('verifying')}
          </span>
        ) : f.validated === true ? (
          <span className="flex items-center gap-1 text-[11px] text-emerald-400 font-mono font-bold">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {t('verified')}
            {f.quote && f.quote.symbol.toUpperCase() !== f.symbol.trim().toUpperCase() && ` · ${f.quote.symbol}`}
          </span>
        ) : f.validated === false ? (
          <span className="flex items-center gap-1 text-[11px] text-rose-400 font-mono font-bold">
            <AlertCircle className="w-3.5 h-3.5" />
            {t('invalidAsset')}
          </span>
        ) : null}
      </div>

      <div className="relative">
        <input
          type="text"
          value={f.symbol}
          onChange={(e) => f.changeSymbol(e.target.value)}
          placeholder={t('symbolPlaceholder')}
          className={`${INPUT} text-base font-bold`}
          required
        />
        {f.searchResults.length > 0 && (
          <div className="absolute top-full left-0 right-0 z-30 bg-[#161d2b] rounded-xl mt-1 shadow-2xl max-h-48 overflow-y-auto divide-y divide-white/[0.04]">
            {f.searchResults.map((r) => (
              <div
                key={`${r.symbol}-${r.assetType}`}
                onClick={() => f.pickSearchResult(r)}
                className="p-2.5 px-4 hover:bg-[#1f293d] cursor-pointer flex justify-between items-center text-xs transition"
              >
                <div className="flex flex-col">
                  <span className="font-mono font-bold text-white">{r.symbol}</span>
                  <span className="text-[10px] text-slate-400 truncate max-w-[200px]">{r.name}</span>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-white/5 text-slate-300">{r.exchange || 'GLOBAL'}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {f.validated === false && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-500/10 text-rose-300 text-xs">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <div className="flex flex-col">
            <span className="font-bold text-rose-200">{t('assetNotFoundTitle')}</span>
            <span className="text-[11px] text-rose-300/90 mt-0.5">
              {f.notFoundSymbol ? t('assetNotFoundDetail', { symbol: f.notFoundSymbol }) : t('assetInvalidDetail', { symbol: f.symbol })}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

/** Quantity (or amount) and price inputs with quick-pick chips. */
const QuantityFields: React.FC<{ f: TradeForm }> = ({ f }) => {
  const { language } = useApp();
  const t = useT(messages);
  const cur = currencySymbol(f.currency).trim() || f.currency;

  const priceField = (
    <div className="flex flex-col gap-1.5">
      <label className={LABEL}>{t('tradePrice', { currency: cur })}</label>
      <input
        type="text"
        inputMode="decimal"
        value={f.priceInput}
        onChange={(e) => f.changePrice(e.target.value)}
        placeholder={f.quote ? String(f.quote.price) : t('marketPrice')}
        className={`${INPUT} text-base font-bold`}
      />
    </div>
  );

  if (f.inputType === 'SHARES') {
    return (
      <div className="flex flex-col gap-2">
        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between items-center">
              <label className={LABEL}>{t('quantity')}</label>
              {f.mode === 'SELL' && f.position && (
                <span className="text-[10px] text-slate-400 font-mono">
                  {t('maxShares', { shares: formatShares(f.position.shares, language) })}
                </span>
              )}
            </div>
            <input
              type="text"
              inputMode="decimal"
              value={f.sharesInput}
              onChange={(e) => f.setSharesInput(e.target.value)}
              placeholder="0.00"
              className={`${INPUT} text-base font-bold`}
              required
            />
          </div>
          {priceField}
        </div>

        {f.mode === 'SELL' && f.position ? (
          <div className="grid grid-cols-4 gap-1.5 mt-1">
            {[0.25, 0.5, 0.75, 1.0].map((pct) => (
              <button
                key={pct}
                type="button"
                onClick={() => f.setSharesInput(String(pct === 1 ? f.position!.shares : Number((f.position!.shares * pct).toFixed(6))))}
                className={CHIP}
              >
                {t('percentChip', { pct: pct * 100 })}
              </button>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-6 gap-1.5 mt-1">
            {[0.05, 0.1, 0.5, 1, 5, 10].map((count) => (
              <button key={count} type="button" onClick={() => f.setSharesInput(String(count))} className={CHIP}>
                {count}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <div className="flex justify-between items-center">
            <label className={LABEL}>{t('tradeAmount', { currency: cur })}</label>
          </div>
          <input
            type="text"
            inputMode="decimal"
            value={f.cashInput}
            onChange={(e) => f.setCashInput(e.target.value)}
            placeholder="0.00"
            className={`${INPUT} text-base font-bold`}
            required
          />
        </div>
        {priceField}
      </div>

      <div className="flex items-center justify-between px-1 text-[11px] font-mono text-slate-400">
        <span>{t('computedShares')}</span>
        <span className="text-emerald-400 font-bold">{t('approxShares', { shares: f.shares > 0 ? f.shares.toFixed(6) : '0.000000' })}</span>
      </div>

      <div className="grid grid-cols-4 gap-1.5 mt-1">
        {(f.currency === 'TRY' ? [500, 1000, 5000, 10000] : [50, 100, 500, 1000]).map((amt) => (
          <button key={amt} type="button" onClick={() => f.setCashInput(String(amt))} className={CHIP}>
            {formatPrice(amt, f.currency, { decimals: 0 })}
          </button>
        ))}
      </div>
    </div>
  );
};
