import React from 'react';
import { Minimize2, ZoomIn } from 'lucide-react';
import type { ChartIndicators } from '../../../context/AppContext';
import { useT } from '../../../i18n';
import messages from '../../../i18n/locales/stock';
import { ChartTypeTabs, MeasureToggle, TimeframeTabs, type ChartControls } from './ChartToolbar';
import type { CanvasHandlers } from './useChartInteraction';

const INDICATOR_BUTTONS: { key: keyof ChartIndicators; label: string; activeClass: string }[] = [
  { key: 'showSMA20', label: 'SMA 20', activeClass: 'bg-sky-500/20 text-sky-300 font-black' },
  { key: 'showSMA50', label: 'SMA 50', activeClass: 'bg-amber-500/20 text-amber-300 font-black' },
  { key: 'showSMA200', label: 'SMA 200', activeClass: 'bg-purple-500/20 text-purple-300 font-black' },
  { key: 'showBollinger', label: 'Bollinger', activeClass: 'bg-cyan-500/20 text-cyan-300 font-black' },
  { key: 'showRSI', label: 'RSI', activeClass: 'bg-pink-500/20 text-pink-400 font-black' },
];

const indicatorClass = (on: boolean, activeClass: string) =>
  `h-full px-3.5 rounded-lg flex items-center justify-center transition ${on ? activeClass : 'text-slate-500 hover:text-slate-300'}`;

interface FullscreenChartProps {
  /** API symbol (e.g. THYAO.IS). */
  symbol: string;
  controls: ChartControls;
  indicators: ChartIndicators;
  onToggleIndicator: (key: keyof ChartIndicators) => void;
  /** The volume toggle is only offered when the series publishes volume. */
  hasVolume: boolean;
  /** Zoom level in % of the full series, or null when not zoomed. */
  zoomPercent: number | null;
  onResetZoom: () => void;
  onClose: () => void;
  canvasRef: React.RefObject<HTMLCanvasElement>;
  canvasHandlers: CanvasHandlers;
  cursorClass: string;
  /** Measurement banner (when a range is measured). */
  banner: React.ReactNode;
  /** OHLC HUD (when no range is measured). */
  hud: React.ReactNode;
  /** Loading / error / empty overlay. */
  placeholder: React.ReactNode;
}

/** Fullscreen "advanced analysis" terminal: indicators, wheel zoom, drag pan and the measure tool. */
export const FullscreenChart: React.FC<FullscreenChartProps> = ({
  symbol,
  controls,
  indicators,
  onToggleIndicator,
  hasVolume,
  zoomPercent,
  onResetZoom,
  onClose,
  canvasRef,
  canvasHandlers,
  cursorClass,
  banner,
  hud,
  placeholder,
}) => {
  const t = useT(messages);
  const shortSymbol = symbol.replace('.IS', '');

  return (
    <div className="fixed inset-0 z-50 bg-[#090d16] flex flex-col p-4 sm:p-6 overflow-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
        {/* Asset */}
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#222d42] flex items-center justify-center font-mono font-black text-sm text-slate-100">
            {shortSymbol.substring(0, 3)}
          </div>
          <div>
            <span className="font-mono font-black text-lg text-white block leading-tight">{shortSymbol}</span>
            <span className="text-xs text-slate-400 font-sans">{t('fullSubtitle')}</span>
          </div>
        </div>

        {/* Timeframe, chart style, measure tool */}
        <div className="flex flex-wrap items-center gap-2">
          <TimeframeTabs variant="full" value={controls.timeframe} onChange={controls.onTimeframeChange} />
          <ChartTypeTabs variant="full" value={controls.chartType} onChange={controls.onChartTypeChange} isFund={controls.isFund} />
          <MeasureToggle variant="full" active={controls.isMeasuring} onClick={controls.onToggleMeasure} />
        </div>

        {/* Indicators, zoom reset, close */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="h-10 flex items-center gap-1.5 text-xs sm:text-sm font-mono font-bold bg-[#141b27] p-1 rounded-xl shrink-0">
            {INDICATOR_BUTTONS.map(({ key, label, activeClass }) => (
              <button key={key} onClick={() => onToggleIndicator(key)} className={indicatorClass(indicators[key], activeClass)}>
                {label}
              </button>
            ))}
            {hasVolume && (
              <button
                onClick={() => onToggleIndicator('showVolume')}
                className={indicatorClass(indicators.showVolume, 'bg-emerald-500/20 text-emerald-300 font-black')}
              >
                {t('volumeToggle')}
              </button>
            )}
          </div>

          {zoomPercent !== null && (
            <button
              onClick={onResetZoom}
              className="h-10 flex items-center gap-1.5 px-3 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 font-mono text-xs sm:text-sm font-bold transition shadow-sm shrink-0"
              title={t('zoomResetTitle')}
            >
              <ZoomIn className="w-3.5 h-3.5 shrink-0" />
              <span>{t('zoomPercent', { pct: zoomPercent })}</span>
              <span className="text-[10px] opacity-75 font-normal ml-0.5 underline">{t('reset')}</span>
            </button>
          )}

          <button
            onClick={onClose}
            className="h-10 flex items-center justify-center gap-1.5 px-4 rounded-xl bg-rose-600/20 hover:bg-rose-600 text-rose-400 hover:text-white font-mono font-bold text-xs sm:text-sm transition shadow-sm shrink-0"
            title={t('exitFullTitle')}
          >
            <Minimize2 className="w-4 h-4 shrink-0" />
            <span>{t('exitFull')}</span>
          </button>
        </div>
      </div>

      {banner}
      {hud}

      {/* Canvas */}
      <div className="flex-1 w-full bg-[#0c1018] rounded-b-xl overflow-hidden relative min-h-[450px]">
        <canvas ref={canvasRef} {...canvasHandlers} className={`w-full h-full block select-none ${cursorClass}`} />
        {placeholder}
      </div>
    </div>
  );
};
