import React from 'react';
import { Activity, CandlestickChart, LineChart as LineChartIcon, Maximize2, MoveHorizontal } from 'lucide-react';
import { useT } from '../../../i18n';
import messages from '../../../i18n/locales/stock';
import { TIMEFRAMES, type ChartDrawType, type Timeframe } from './types';

/** The inline card and the fullscreen terminal use the same controls on slightly different backgrounds. */
export type ToolbarVariant = 'inline' | 'full';

const TRACK_BG: Record<ToolbarVariant, string> = { inline: 'bg-[#182030]', full: 'bg-[#141b27]' };

/** State and callbacks shared by the inline toolbar and the fullscreen header. */
export interface ChartControls {
  timeframe: Timeframe;
  onTimeframeChange: (tf: Timeframe) => void;
  /** Effective chart type (daily-NAV funds are forced to area). */
  chartType: ChartDrawType;
  onChartTypeChange: (type: ChartDrawType) => void;
  isFund: boolean;
  isMeasuring: boolean;
  onToggleMeasure: () => void;
}

export const TimeframeTabs: React.FC<{ variant: ToolbarVariant; value: Timeframe; onChange: (tf: Timeframe) => void }> = ({
  variant,
  value,
  onChange,
}) => (
  <div
    className={`h-10 flex items-center gap-1 ${TRACK_BG[variant]} p-1 rounded-xl text-xs sm:text-sm font-mono font-bold shrink-0 overflow-x-auto max-w-full`}
  >
    {TIMEFRAMES.map((tf) => (
      <button
        key={tf}
        onClick={() => onChange(tf)}
        className={`h-full px-2.5 sm:px-3 rounded-lg flex items-center justify-center transition whitespace-nowrap ${
          value === tf ? 'bg-[#222c3f] text-emerald-400 font-extrabold shadow-sm' : 'text-slate-400 hover:text-slate-200'
        }`}
      >
        {tf}
      </button>
    ))}
  </div>
);

const typeButtonClass = (active: boolean) =>
  `h-full flex items-center gap-1.5 px-3.5 rounded-lg transition ${
    active ? 'bg-[#222c3f] text-white shadow-sm font-extrabold' : 'text-slate-400 hover:text-slate-200'
  }`;

export const ChartTypeTabs: React.FC<{
  variant: ToolbarVariant;
  value: ChartDrawType;
  onChange: (type: ChartDrawType) => void;
  isFund: boolean;
}> = ({ variant, value, onChange, isFund }) => {
  const t = useT(messages);
  // The inline card has a tooltip on every style button; fullscreen only explains the disabled candle button.
  const titles = variant === 'inline';
  return (
    <div className={`h-10 flex items-center gap-1 ${TRACK_BG[variant]} p-1 rounded-xl text-xs sm:text-sm font-bold shrink-0`}>
      <button
        onClick={() => onChange('candlestick')}
        disabled={isFund}
        className={`${typeButtonClass(value === 'candlestick')} disabled:opacity-40 disabled:cursor-not-allowed`}
        title={isFund ? t('candleDisabledForFund') : titles ? t('chartCandleTitle') : undefined}
      >
        <CandlestickChart className="w-4 h-4 text-emerald-400 shrink-0" />
        <span>{t('chartCandle')}</span>
      </button>
      <button
        onClick={() => onChange('area')}
        className={typeButtonClass(value === 'area')}
        title={titles ? t('chartAreaTitle') : undefined}
      >
        <Activity className="w-4 h-4 text-cyan-400 shrink-0" />
        <span>{t('chartArea')}</span>
      </button>
      <button
        onClick={() => onChange('line')}
        className={typeButtonClass(value === 'line')}
        title={titles ? t('chartLineTitle') : undefined}
      >
        <LineChartIcon className="w-4 h-4 text-amber-400 shrink-0" />
        <span>{t('chartLine')}</span>
      </button>
    </div>
  );
};

export const MeasureToggle: React.FC<{ variant: ToolbarVariant; active: boolean; onClick: () => void }> = ({
  variant,
  active,
  onClick,
}) => {
  const t = useT(messages);
  return (
    <button
      onClick={onClick}
      className={`h-10 flex items-center justify-center gap-2 px-4 rounded-xl font-mono text-xs sm:text-sm font-bold transition shrink-0 ${
        active ? 'bg-indigo-500/20 text-indigo-300 shadow-sm' : `${TRACK_BG[variant]} hover:bg-[#222c3f] text-slate-200 hover:text-white`
      }`}
      title={variant === 'inline' ? t('measureToggleTitle') : t('measureToggleTitleFull')}
    >
      <MoveHorizontal className={`w-4 h-4 stroke-[2.5] shrink-0 ${active ? 'text-indigo-300' : 'text-indigo-400'}`} />
      <span>{active ? t('measureOn') : t('measureOff')}</span>
    </button>
  );
};

/** Controls bar above the inline chart. */
export const ChartToolbar: React.FC<ChartControls & { onOpenFullScreen: () => void }> = ({
  timeframe,
  onTimeframeChange,
  chartType,
  onChartTypeChange,
  isFund,
  isMeasuring,
  onToggleMeasure,
  onOpenFullScreen,
}) => {
  const t = useT(messages);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-[#131926]">
      <TimeframeTabs variant="inline" value={timeframe} onChange={onTimeframeChange} />

      <div className="flex flex-wrap items-center gap-2">
        <ChartTypeTabs variant="inline" value={chartType} onChange={onChartTypeChange} isFund={isFund} />
        <MeasureToggle variant="inline" active={isMeasuring} onClick={onToggleMeasure} />
        <button
          onClick={onOpenFullScreen}
          className="h-10 flex items-center justify-center gap-1.5 px-4 rounded-xl bg-[#182030] hover:bg-[#222c3f] text-white font-mono text-xs sm:text-sm font-bold transition shadow-sm shrink-0"
          title={t('advancedTitle')}
        >
          <Maximize2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{t('advanced')}</span>
        </button>
      </div>
    </div>
  );
};
