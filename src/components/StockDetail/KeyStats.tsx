import React from 'react';
import { StockQuote } from '../../types/stock';
import { useApp } from '../../context/AppContext';
import { useT } from '../../i18n';
import common from '../../i18n/locales/common';
import messages from '../../i18n/locales/stock';
import { formatCompact, formatDate, formatPrice } from '../../utils/format';
import { Activity, Info } from 'lucide-react';

interface KeyStatsProps {
  quote: StockQuote | null;
  loading: boolean;
}

const isNum = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v);

/** Position (0-100) of price inside [low, high], or null when the range is unknown/empty. */
const rangePosition = (price: number, low: number | null, high: number | null): number | null => {
  if (!isNum(low) || !isNum(high) || high <= low) return null;
  return Math.min(100, Math.max(0, ((price - low) / (high - low)) * 100));
};

export const KeyStats: React.FC<KeyStatsProps> = ({ quote, loading }) => {
  const { language } = useApp();
  const t = useT(messages);
  const tc = useT(common);

  if (loading) {
    return (
      <div className="bg-[#101520] rounded-2xl p-5 min-h-[180px] flex items-center justify-center text-slate-400 text-sm">
        {t('statsLoading')}
      </div>
    );
  }

  // The page shows its own error state when the quote could not be loaded.
  if (!quote) return null;

  const isTefas = quote.category === 'TEFAS' || quote.exchange === 'TEFAS' || quote.pricingType === 'DAILY_NAV';
  const isFund = quote.pricingType === 'DAILY_NAV';
  const px = (v: number | null | undefined) => formatPrice(v, quote.currency, { isFund });

  const dayPositionPct = rangePosition(quote.price, quote.dayLow, quote.dayHigh);
  const yearPositionPct = rangePosition(quote.price, quote.fiftyTwoWeekLow, quote.fiftyTwoWeekHigh);

  const hasMarketCap = isNum(quote.marketCap);
  const approxSuffix = quote.marketCapApprox ? t('approxSuffix') : '';
  const marketCapText = hasMarketCap ? formatCompact(quote.marketCap, language) : '-';
  const marketCapTitle = quote.marketCapApprox ? t('marketCapApproxTitle') : undefined;

  const navDateText = quote.navDate ? formatDate(Date.parse(quote.navDate), language) : '-';

  return (
    <div className="bg-[#101520] rounded-2xl p-5 flex flex-col gap-4 shadow-lg">
      {/* Header */}
      <div className="pb-3 border-b border-white/[0.08] flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Activity className="w-5 h-5 text-emerald-400 shrink-0" />
          <h3 className="font-bold text-sm sm:text-base text-white">{isTefas ? t('statsTitleFund') : t('statsTitle')}</h3>
        </div>
      </div>

      {/* Day & 52-Week Price Range Sliders (equities only; daily-NAV funds have no intraday range) */}
      {!isTefas && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pb-2 border-b border-white/[0.06]">
          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between text-xs text-slate-300">
              <span className="font-medium">{t('dayRange')}</span>
              <span className="font-bold text-emerald-400 font-mono">{px(quote.price)}</span>
            </div>
            <div className="relative w-full h-2 bg-[#182030] rounded-full overflow-hidden">
              {dayPositionPct !== null && (
                <div
                  className="absolute top-0 bottom-0 bg-gradient-to-r from-emerald-500 to-cyan-500 rounded-full"
                  style={{ width: `${dayPositionPct}%` }}
                />
              )}
            </div>
            <div className="flex justify-between text-[11px] text-slate-400 font-mono">
              <span>
                {t('low')}: {px(quote.dayLow)}
              </span>
              <span>
                {t('high')}: {px(quote.dayHigh)}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between text-xs text-slate-300">
              <span className="font-medium">{t('yearRange')}</span>
              <span className="font-bold text-cyan-400 font-mono">
                {yearPositionPct !== null ? t('yearRangePosition', { pct: yearPositionPct.toFixed(0) }) : '-'}
              </span>
            </div>
            <div className="relative w-full h-2 bg-[#182030] rounded-full overflow-hidden">
              {yearPositionPct !== null && (
                <div
                  className="absolute top-0 bottom-0 bg-gradient-to-r from-cyan-500 to-indigo-500 rounded-full"
                  style={{ width: `${yearPositionPct}%` }}
                />
              )}
            </div>
            <div className="flex justify-between text-[11px] text-slate-400 font-mono">
              <span>
                {t('yearLow')}: {px(quote.fiftyTwoWeekLow)}
              </span>
              <span>
                {t('yearHigh')}: {px(quote.fiftyTwoWeekHigh)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* TEFAS fund details: only values published by TEFAS; missing ones are shown as "-" */}
      {isTefas ? (
        <div className="bg-[#141b27] p-4 sm:p-5 rounded-xl flex flex-col gap-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-0 text-xs sm:text-sm">
            {/* Left Column: descriptive */}
            <div className="flex flex-col divide-y divide-white/[0.05]">
              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-400 font-sans">{t('fundManager')}</span>
                <span className="font-mono font-bold text-white truncate max-w-[200px]" title={quote.manager || undefined}>
                  {quote.manager || '-'}
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-400 font-sans">{t('fundType')}</span>
                <span className="font-mono font-bold text-slate-200 truncate max-w-[200px]" title={quote.subSector || undefined}>
                  {quote.subSector || '-'}
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-400 font-sans">{t('priceDate')}</span>
                <span className="font-mono font-bold text-slate-200">{navDateText}</span>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-400 font-sans">{t('categoryRank')}</span>
                <span className="font-mono font-bold text-slate-200">{quote.returns?.categoryRank || '-'}</span>
              </div>
            </div>

            {/* Right Column: numeric */}
            <div className="flex flex-col divide-y divide-white/[0.05] border-t md:border-t-0 border-white/[0.05]">
              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-400 font-sans">
                  {t('fundSize')}
                  {hasMarketCap ? approxSuffix : ''}
                </span>
                <span className="font-mono font-bold text-white" title={marketCapTitle}>
                  {marketCapText}
                </span>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-400 font-sans">{t('managementFee')}</span>
                <span className="font-mono font-bold text-slate-200">{quote.fee || '-'}</span>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-400 font-sans">{t('riskLevel')}</span>
                <span className="font-mono font-bold text-amber-400">{isNum(quote.risk) ? `${quote.risk} / 7` : '-'}</span>
              </div>

              <div className="flex items-center justify-between py-2.5">
                <span className="text-slate-400 font-sans">{t('unitPriceNav')}</span>
                <span className="font-mono font-bold text-slate-200">{px(quote.price)}</span>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-white/[0.06] flex items-start gap-2 text-xs text-slate-400 font-sans">
            <Info className="w-4 h-4 shrink-0 text-slate-500 mt-px" />
            <span>{t('fundFeeNote')}</span>
          </div>
        </div>
      ) : (
        /* Stock Financial Metrics Grid */
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3 text-xs sm:text-sm font-mono">
          {hasMarketCap && (
            <div className="bg-[#141b27] p-3 rounded-xl flex flex-col gap-0.5" title={marketCapTitle}>
              <span className="text-xs text-slate-400 font-sans font-medium">
                {tc('marketCap')}
                {approxSuffix}
              </span>
              <span className="font-bold text-white text-sm sm:text-base">{marketCapText}</span>
            </div>
          )}

          <div className="bg-[#141b27] p-3 rounded-xl flex flex-col gap-0.5">
            <span className="text-xs text-slate-400 font-sans font-medium">{t('dailyVolume')}</span>
            <span className="font-bold text-slate-100 text-sm sm:text-base">{formatCompact(quote.volume, language)}</span>
          </div>

          <div className="bg-[#141b27] p-3 rounded-xl flex flex-col gap-0.5">
            <span className="text-xs text-slate-400 font-sans font-medium">{t('dayLow')}</span>
            <span className="font-bold text-slate-100 text-sm sm:text-base">{px(quote.dayLow)}</span>
          </div>

          <div className="bg-[#141b27] p-3 rounded-xl flex flex-col gap-0.5">
            <span className="text-xs text-slate-400 font-sans font-medium">{t('dayHigh')}</span>
            <span className="font-bold text-slate-100 text-sm sm:text-base">{px(quote.dayHigh)}</span>
          </div>

          <div className="bg-[#141b27] p-3 rounded-xl flex flex-col gap-0.5">
            <span className="text-xs text-slate-400 font-sans font-medium">{tc('previousClose')}</span>
            <span className="font-bold text-slate-100 text-sm sm:text-base">{px(quote.previousClose)}</span>
          </div>

          <div className="bg-[#141b27] p-3 rounded-xl flex flex-col gap-0.5">
            <span className="text-xs text-slate-400 font-sans font-medium">{t('exchangeCurrency')}</span>
            <span className="font-bold text-slate-100 text-sm sm:text-base">
              {quote.exchange || '-'} / {quote.currency || '-'}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
