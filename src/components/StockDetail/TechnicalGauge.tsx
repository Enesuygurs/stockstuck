import React from 'react';
import { TechnicalAnalysisData } from '../../types/stock';
import { useApp } from '../../context/AppContext';
import { useT } from '../../i18n';
import messages from '../../i18n/locales/stock';
import { Gauge, AlertTriangle } from 'lucide-react';
import { ratingZone } from './technical/rating';
import { makeFmtPx } from './technical/format';
import { GaugeDial } from './technical/GaugeDial';
import { IndicatorTables } from './technical/IndicatorTables';
import { PivotsCard } from './technical/PivotsCard';
import { TechnicalSummary } from './technical/TechnicalSummary';

interface TechnicalGaugeProps {
  data: TechnicalAnalysisData | null;
  loading: boolean;
  /** Fetch error message, shown when data is null and not loading. */
  error?: string | null;
  /** Asset currency, used for target / stop / ATR values. */
  currency?: string;
  /** Daily-NAV fund (TEFAS): 6-decimal prices, no intraday range so no pivots. */
  isFund?: boolean;
}

export const TechnicalGauge: React.FC<TechnicalGaugeProps> = ({ data, loading, error, currency, isFund = false }) => {
  const { language } = useApp();
  const t = useT(messages);
  const tr = language === 'tr';

  if (loading) {
    return (
      <div className="bg-[#101520] rounded-2xl p-6 flex items-center justify-center min-h-[320px] text-slate-400 text-sm">
        {t('techLoading')}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="bg-[#101520] rounded-2xl p-6 flex flex-col items-center justify-center gap-2 min-h-[200px] text-slate-400 text-sm text-center">
        <AlertTriangle className="w-5 h-5 text-amber-400" />
        <span>{t('techNoData')}</span>
        {error && <span className="text-xs text-slate-500">{error}</span>}
      </div>
    );
  }

  const { score, rating, ratingEn, indicators, movingAverages, oscillators, pivots, outlook } = data;

  // Zone and colours come from the server's rating so the badge and the dial always agree.
  const activeZoneIndex = ratingZone(rating, score);
  const isBuy = activeZoneIndex >= 3;
  const isSell = activeZoneIndex <= 1;
  const ratingLabel = tr ? rating : ratingEn;

  const fmtPx = makeFmtPx(currency, isFund);

  return (
    <div className="bg-[#101520] rounded-2xl p-5 flex flex-col gap-4 shadow-lg">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
        <div className="flex items-center gap-2.5">
          <Gauge className="w-5 h-5 text-emerald-400 shrink-0" />
          <h3 className="font-bold text-sm sm:text-base text-white">{t('techTitle')}</h3>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`px-2.5 py-0.5 rounded-lg text-xs font-mono font-black ${
              isBuy ? 'bg-emerald-500/20 text-emerald-400' : isSell ? 'bg-rose-500/20 text-rose-400' : 'bg-amber-500/20 text-amber-400'
            }`}
          >
            {ratingLabel}
          </span>
          <span className="text-xs font-mono text-slate-400 font-bold">{score} / 100</span>
        </div>
      </div>

      {/* Speedometer Gauge Visual */}
      <GaugeDial score={score} ratingLabel={ratingLabel} activeZoneIndex={activeZoneIndex} isBuy={isBuy} isSell={isSell} />

      {/* Breakdown: Oscillators & MAs */}
      <IndicatorTables indicators={indicators} oscillators={oscillators} movingAverages={movingAverages} isFund={isFund} fmtPx={fmtPx} />

      {/* Pivot Points */}
      <PivotsCard pivots={pivots} isFund={isFund} />

      {/* Technical Summary (template text generated from the indicators above) */}
      <TechnicalSummary outlook={outlook} tr={tr} fmtPx={fmtPx} />
    </div>
  );
};
