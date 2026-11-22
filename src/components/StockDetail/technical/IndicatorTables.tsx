import React from 'react';
import { TechnicalAnalysisData } from '../../../types/stock';
import { useT } from '../../../i18n';
import messages from '../../../i18n/locales/stock';
import { priceDecimals } from '../../../utils/format';
import { Activity, TrendingUp } from 'lucide-react';
import { fmtNum } from './format';
import { signalLabel } from './signalLabels';

interface IndicatorTablesProps {
  indicators: TechnicalAnalysisData['indicators'];
  oscillators: TechnicalAnalysisData['oscillators'];
  movingAverages: TechnicalAnalysisData['movingAverages'];
  isFund: boolean;
  fmtPx: (v: number | null | undefined) => string;
}

/** Breakdown: oscillators (RSI / MACD / Stoch / %B / ADX / ATR) and moving averages. */
export const IndicatorTables: React.FC<IndicatorTablesProps> = ({ indicators, oscillators, movingAverages, isFund, fmtPx }) => {
  const t = useT(messages);

  const rsiValue = indicators.rsi.value;
  const macdHist = indicators.macd.histogram;
  const stochK = indicators.stochastic.k;
  const percentB = indicators.bollingerBands?.percentB ?? null;
  const adx = indicators.adx;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-1 gap-3">
      {/* Oscillators */}
      <div className="bg-[#141b27] p-3.5 rounded-xl flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/5">
          <div className="flex items-center gap-2 shrink-0">
            <Activity className="w-4 h-4 text-sky-400 shrink-0" />
            <span className="font-bold text-slate-200 text-xs sm:text-sm whitespace-nowrap">{t('oscillators')}</span>
          </div>
          <div className="flex items-center gap-1.5 text-[10px] font-mono font-bold shrink-0">
            <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 border border-emerald-500/20 whitespace-nowrap">
              {t('summaryCount', { label: t('signalBuy'), count: oscillators.summary.buy })}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-400 border border-rose-500/20 whitespace-nowrap">
              {t('summaryCount', { label: t('signalSell'), count: oscillators.summary.sell })}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-slate-500/15 text-slate-300 border border-slate-500/20 whitespace-nowrap">
              {t('summaryCount', { label: t('signalNeutral'), count: oscillators.summary.neutral })}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-2 text-xs font-mono">
          {/* RSI */}
          <div className="flex justify-between items-center py-0.5">
            <span className="text-slate-400 font-medium">RSI (14)</span>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-white font-bold">{fmtNum(rsiValue)}</span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold whitespace-nowrap ${
                  rsiValue !== null && rsiValue < 30
                    ? 'text-emerald-400 bg-emerald-500/20'
                    : rsiValue !== null && rsiValue > 70
                      ? 'text-rose-400 bg-rose-500/20'
                      : 'text-slate-300 bg-[#182030]'
                }`}
              >
                {signalLabel(t, indicators.rsi.signal)}
              </span>
            </div>
          </div>

          {/* MACD */}
          <div className="flex justify-between items-center py-0.5">
            <span className="text-slate-400 font-medium">MACD (12,26)</span>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-white font-bold" title={t('histogram')}>
                {fmtNum(macdHist, priceDecimals(macdHist, { isFund }))}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold whitespace-nowrap ${
                  macdHist === null
                    ? 'text-slate-300 bg-[#182030]'
                    : macdHist >= 0
                      ? 'text-emerald-400 bg-emerald-500/20'
                      : 'text-rose-400 bg-rose-500/20'
                }`}
              >
                {signalLabel(t, indicators.macd.signal)}
              </span>
            </div>
          </div>

          {/* Stochastic */}
          <div className="flex justify-between items-center py-0.5">
            <span className="text-slate-400 font-medium">Stoch %K (14)</span>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-white font-bold" title={`%D: ${fmtNum(indicators.stochastic.d)}`}>
                {fmtNum(stochK)}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold whitespace-nowrap ${
                  stochK !== null && stochK < 20
                    ? 'text-emerald-400 bg-emerald-500/20'
                    : stochK !== null && stochK > 80
                      ? 'text-rose-400 bg-rose-500/20'
                      : 'text-slate-300 bg-[#182030]'
                }`}
              >
                {signalLabel(t, indicators.stochastic.signal)}
              </span>
            </div>
          </div>

          {/* Bollinger %B */}
          {percentB !== null && (
            <div className="flex justify-between items-center py-0.5">
              <span className="text-slate-400 font-medium">Bollinger %B</span>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-white font-bold">{fmtNum(percentB)}</span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold whitespace-nowrap ${
                    percentB < 0
                      ? 'text-emerald-400 bg-emerald-500/20'
                      : percentB > 1
                        ? 'text-rose-400 bg-rose-500/20'
                        : 'text-slate-300 bg-[#182030]'
                  }`}
                >
                  {percentB < 0 ? t('signalOversold') : percentB > 1 ? t('signalOverbought') : t('signalInBand')}
                </span>
              </div>
            </div>
          )}

          {/* ADX (trend strength, not direction) */}
          <div className="flex justify-between items-center py-0.5">
            <span className="text-slate-400 font-medium">ADX (14)</span>
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-white font-bold">{fmtNum(adx)}</span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold whitespace-nowrap text-slate-300 bg-[#182030]">
                {adx === null ? '-' : adx >= 25 ? t('strongTrend') : t('weakTrend')}
              </span>
            </div>
          </div>

          {/* ATR (volatility, price units) */}
          <div className="flex justify-between items-center py-0.5">
            <span className="text-slate-400 font-medium">ATR (14)</span>
            <span className="text-white font-bold">{fmtPx(indicators.atr)}</span>
          </div>
        </div>
      </div>

      {/* Moving Averages */}
      <div className="bg-[#141b27] p-3.5 rounded-xl flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/5">
          <div className="flex items-center gap-2 shrink-0">
            <TrendingUp className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="font-bold text-slate-200 text-xs sm:text-sm whitespace-nowrap">{t('movingAverages')}</span>
          </div>
          <div className="flex items-center gap-1.5 text-[10px] font-mono font-bold shrink-0">
            <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 border border-emerald-500/20 whitespace-nowrap">
              {t('summaryCount', { label: t('signalBuy'), count: movingAverages.summary.buy })}
            </span>
            <span className="px-2 py-0.5 rounded-md bg-rose-500/15 text-rose-400 border border-rose-500/20 whitespace-nowrap">
              {t('summaryCount', { label: t('signalSell'), count: movingAverages.summary.sell })}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-1.5 text-xs font-mono max-h-[160px] overflow-y-auto pr-1">
          {movingAverages.list.map((ma) => (
            <div key={ma.name} className="flex justify-between items-center py-0.5">
              <span className="text-slate-400 font-medium">{ma.name}</span>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-slate-300 font-bold">
                  {ma.value !== null ? fmtNum(ma.value, priceDecimals(ma.value, { isFund })) : t('signalNA')}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-bold whitespace-nowrap ${
                    ma.signal === 'AL'
                      ? 'text-emerald-400 bg-emerald-500/20'
                      : ma.signal === 'SAT'
                        ? 'text-rose-400 bg-rose-500/20'
                        : 'text-slate-300 bg-[#182030]'
                  }`}
                >
                  {signalLabel(t, ma.signal)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
