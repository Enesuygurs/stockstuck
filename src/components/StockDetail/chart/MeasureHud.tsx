import React from 'react';
import { RotateCcw, X } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useT } from '../../../i18n';
import common from '../../../i18n/locales/common';
import messages from '../../../i18n/locales/stock';
import { formatPercent } from '../../../utils/format';
import { formatNumber } from '../../../utils/format';
import type { PriceFormatter, RangeMeasurement } from './types';
import type { ToolbarVariant } from './ChartToolbar';

const Divider = () => <div className="h-3.5 w-px bg-white/10" />;

interface MeasureBannerProps {
  variant: ToolbarVariant;
  m: RangeMeasurement;
  hasVolume: boolean;
  fmtPrice: PriceFormatter;
  onReset: () => void;
  /** Inline card only: leaves measure mode. */
  onExit?: () => void;
}

/** Result of a range measurement: dates, change, span, high/low and (when published) volume. */
export const MeasureBanner: React.FC<MeasureBannerProps> = ({ variant, m, hasVolume, fmtPrice, onReset, onExit }) => {
  const { language } = useApp();
  const t = useT(messages);
  const tc = useT(common);
  const placement = variant === 'inline' ? 'mx-4 my-2' : 'my-2';

  return (
    <div
      className={`${placement} px-4 py-2.5 rounded-xl bg-[#141c2b] shadow-lg flex items-center justify-between gap-4 text-xs font-mono overflow-x-auto whitespace-nowrap scrollbar-none`}
    >
      <div className="flex items-center gap-3.5">
        {/* Range interval */}
        <div className="flex items-center gap-1.5">
          <span className={`w-2 h-2 rounded-full ${m.isPositive ? 'bg-emerald-400' : 'bg-rose-400'}`} />
          <span className="text-slate-400">{t('measureRange')}</span>
          <span className="text-white font-bold">{m.startDate}</span>
          <span className="text-slate-600 font-sans">→</span>
          <span className="text-white font-bold">{m.endDate}</span>
        </div>

        <Divider />

        {/* Price & % difference */}
        <div className="flex items-center gap-1.5">
          <span className="text-slate-400">{variant === 'inline' ? t('measureChange') : t('measureNetChange')}</span>
          <span className={`font-black ${m.isPositive ? 'text-emerald-400' : 'text-rose-400'}`}>
            {fmtPrice(m.diffPrice, m.startPrice, true)}
          </span>
          <span
            className={`px-1.5 py-0.5 rounded text-[11px] font-bold ${
              m.isPositive ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'
            }`}
          >
            {formatPercent(m.diffPercent)}
          </span>
        </div>

        <Divider />

        {/* Duration & bars */}
        <div className="flex items-center gap-1.5 text-slate-300">
          <span className="text-slate-400">{t('measureSpan')}</span>
          <b className="text-white font-bold">{t('measureDays', { count: m.dayCount })}</b>
          <span className="text-slate-400 text-[11px]">{t('measureBars', { count: m.barCount })}</span>
        </div>

        <Divider />

        {/* High & low */}
        <div className="flex items-center gap-2 text-slate-300">
          <span>
            {t('measurePeak')}: <b className="text-emerald-400 font-bold">{fmtPrice(m.high)}</b>
          </span>
          <span className="text-slate-600">/</span>
          <span>
            {t('measureTrough')}: <b className="text-rose-400 font-bold">{fmtPrice(m.low)}</b>
          </span>
        </div>

        {hasVolume && (
          <>
            <Divider />
            <div className="flex items-center gap-1.5 text-slate-300">
              <span className="text-slate-400">{tc('volume')}:</span>
              <b className="text-slate-200">{formatNumber(m.totalVolume, language)}</b>
            </div>
          </>
        )}
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={onReset}
          className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 hover:text-white text-xs font-sans font-medium transition"
          title={t('measureClearTitle')}
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>{t('reset')}</span>
        </button>

        {onExit && (
          <button
            onClick={onExit}
            className="p-1 rounded-lg hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 transition"
            title={t('measureExitTitle')}
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
};

/** Shown while measure mode is on but the second point is not picked yet. */
export const MeasureHint: React.FC<{ hasStart: boolean; onExit: () => void }> = ({ hasStart, onExit }) => {
  const t = useT(messages);
  return (
    <div className="mx-4 my-2 px-3.5 py-2.5 rounded-xl bg-indigo-500/15 text-indigo-300 text-xs font-mono flex items-center justify-between gap-2 animate-fadeIn">
      <div className="flex items-center gap-2.5">
        <span className="w-2 h-2 rounded-full bg-indigo-400 animate-ping" />
        <span>{hasStart ? t('measureHintEnd') : t('measureHintStart')}</span>
      </div>
      <button onClick={onExit} className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-white/5 transition">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
};
