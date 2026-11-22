import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { useT } from '../../i18n';
import messages from '../../i18n/locales/stock';
import type { AssetType } from '../../types/stock';
import { formatClock, formatDate, formatNumber, formatPrice, priceDecimals } from '../../utils/format';
import { ChartPlaceholder, OhlcHud } from './chart/ChartHud';
import { ChartToolbar, type ChartControls } from './chart/ChartToolbar';
import { drawChart } from './chart/draw';
import { FullscreenChart } from './chart/FullscreenChart';
import { visibleRange } from './chart/geometry';
import { bollingerSeries, rsiSeries, smaSeries } from './chart/indicators';
import { barChangePercent, measureRange } from './chart/measure';
import { MeasureBanner, MeasureHint } from './chart/MeasureHud';
import type { PriceFormatter, Timeframe, TimeframePerformance } from './chart/types';
import { useChartData } from './chart/useChartData';
import { useChartInteraction } from './chart/useChartInteraction';

export type { RangeMeasurement, Timeframe, TimeframePerformance } from './chart/types';

interface StockChartProps {
  /** API symbol (e.g. THYAO.IS, AFT.IS, AAPL) */
  symbol: string;
  type?: AssetType;
  /** Asset currency; undefined while the quote is loading (the chart response's own currency wins). */
  currency?: string;
  /**
   * Receives null while there is no data for the current symbol/timeframe.
   * Pass a stable function (e.g. a state setter): it is an effect dependency.
   */
  onPerformanceChange?: (perf: TimeframePerformance | null) => void;
}

const PERF_LABEL_KEY: Record<Timeframe, keyof typeof messages.tr> = {
  '1D': 'perf1D',
  '1W': 'perf1W',
  '1M': 'perf1M',
  '3M': 'perf3M',
  '6M': 'perf6M',
  YTD: 'perfYTD',
  '1Y': 'perf1Y',
  '5Y': 'perf5Y',
  ALL: 'perfALL',
};

export const StockChart: React.FC<StockChartProps> = ({ symbol, type, currency: currencyProp, onPerformanceChange }) => {
  const { language, chartType, setChartType, indicators, toggleIndicator } = useApp();
  const { showSMA20, showSMA50, showSMA200, showBollinger, showVolume, showRSI } = indicators;
  const t = useT(messages);

  const [timeframe, setTimeframe] = useState<Timeframe>('1M');
  const {
    requestKey,
    candles,
    errorMessage,
    isLoading,
    isFund,
    previousClose,
    currency: seriesCurrency,
  } = useChartData(symbol, type, timeframe);
  const currency = seriesCurrency || currencyProp;
  const isIntraday = timeframe === '1D' || timeframe === '1W';

  const {
    canvasRef,
    fullCanvasRef,
    sizeTick,
    isFullScreen,
    openFullScreen,
    closeFullScreen,
    hoverIndex,
    fullHoverIndex,
    isMeasuring,
    measureStartIdx,
    measureEndIdx,
    toggleMeasuring,
    exitMeasuring,
    resetMeasurement,
    zoomRange,
    resetZoom,
    fullCursorClass,
    inlineHandlers,
    fullHandlers,
  } = useChartInteraction(candles, requestKey);

  // Daily-NAV series are flat (open = high = low = close); candles carry no information there.
  const effectiveChartType = isFund && chartType === 'candlestick' ? 'area' : chartType;
  const hasVolume = useMemo(() => candles.some((c) => typeof c.volume === 'number' && c.volume > 0), [candles]);

  const fmtPrice: PriceFormatter = (val, ref, signed = false) => {
    if (!currency) return '-';
    return formatPrice(val, currency, {
      isFund,
      signed,
      decimals: ref !== undefined ? priceDecimals(ref, { isFund }) : undefined,
    });
  };

  const fmtCandleTime = (time: number) => formatDate(time * 1000, language, isIntraday);

  // Broadcast the timeframe performance (or the hovered bar's) to the page header
  useEffect(() => {
    if (!onPerformanceChange) return;
    if (candles.length === 0) {
      onPerformanceChange(null);
      return;
    }

    const hovered = hoverIndex !== null ? candles[hoverIndex] : undefined;
    const activeCandle = hovered ?? candles[candles.length - 1];
    let startPrice = candles[0].open || candles[0].close;
    // For 1D in the default (non-hovered) state, align with the official previous close
    if (timeframe === '1D' && !hovered && previousClose && previousClose > 0) {
      startPrice = previousClose;
    }

    const activePrice = activeCandle.close;
    const change = activePrice - startPrice;
    const changePercent = startPrice > 0 ? Number(((change / startPrice) * 100).toFixed(2)) : 0;

    let label: string;
    if (!hovered) label = t(PERF_LABEL_KEY[timeframe]);
    else if (timeframe === '1D') label = formatClock(activeCandle.time * 1000, language);
    else label = formatDate(activeCandle.time * 1000, language, isIntraday);

    onPerformanceChange({ timeframe, price: activePrice, change, changePercent, label, isHovered: !!hovered });
  }, [candles, timeframe, hoverIndex, previousClose, language, isIntraday, t, onPerformanceChange]);

  // Indicator series (drawn only in fullscreen)
  const closes = useMemo(() => candles.map((c) => c.close), [candles]);
  const sma20 = useMemo(() => smaSeries(closes, 20), [closes]);
  const sma50 = useMemo(() => smaSeries(closes, 50), [closes]);
  const sma200 = useMemo(() => smaSeries(closes, 200), [closes]);
  const bollinger = useMemo(() => bollingerSeries(closes), [closes]);
  const rsi = useMemo(() => rsiSeries(closes), [closes]);

  // Range measurement (start is always the earlier bar; without a fixed end the hover bar is used)
  const measureHoverIdx = isFullScreen ? fullHoverIndex : hoverIndex;
  const rangeMeasurement = useMemo(() => {
    if (measureStartIdx === null || candles.length === 0) return null;
    const end = measureEndIdx ?? measureHoverIdx ?? measureStartIdx;
    return measureRange(candles, measureStartIdx, end, (sec) => formatDate(sec * 1000, language, isIntraday));
  }, [candles, measureStartIdx, measureEndIdx, measureHoverIdx, isIntraday, language]);

  const rsiLabel = t('rsiPane');

  const formatCanvasNumber = useCallback(
    (value: number, decimals: number) =>
      formatNumber(value, language, { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: false }),
    [language],
  );

  // Inline chart: whole series, no indicators
  useEffect(() => {
    if (!canvasRef.current) return;
    drawChart(canvasRef.current, {
      candles,
      range: visibleRange(candles.length, null),
      hoverIdx: hoverIndex,
      chartType: effectiveChartType,
      isFund,
      showVolume: hasVolume,
      overlays: {},
      measure: { start: measureStartIdx, end: measureEndIdx },
      labels: { rsi: rsiLabel },
      formatNumber: formatCanvasNumber,
    });
  }, [
    canvasRef,
    candles,
    effectiveChartType,
    hoverIndex,
    measureStartIdx,
    measureEndIdx,
    sizeTick,
    hasVolume,
    isFund,
    rsiLabel,
    formatCanvasNumber,
  ]);

  // Fullscreen chart: zoom range and the selected indicators
  useEffect(() => {
    if (!isFullScreen || !fullCanvasRef.current) return;
    drawChart(fullCanvasRef.current, {
      candles,
      range: visibleRange(candles.length, zoomRange),
      hoverIdx: fullHoverIndex,
      chartType: effectiveChartType,
      isFund,
      showVolume: showVolume && hasVolume,
      overlays: {
        sma20: showSMA20 ? sma20 : null,
        sma50: showSMA50 ? sma50 : null,
        sma200: showSMA200 ? sma200 : null,
        bollinger: showBollinger ? bollinger : null,
        rsi: showRSI ? rsi : null,
      },
      measure: { start: measureStartIdx, end: measureEndIdx },
      labels: { rsi: rsiLabel },
      formatNumber: formatCanvasNumber,
    });
  }, [
    formatCanvasNumber,
    isFullScreen,
    fullCanvasRef,
    candles,
    effectiveChartType,
    showSMA20,
    showSMA50,
    showSMA200,
    showBollinger,
    showVolume,
    showRSI,
    sma20,
    sma50,
    sma200,
    bollinger,
    rsi,
    fullHoverIndex,
    measureStartIdx,
    measureEndIdx,
    zoomRange,
    sizeTick,
    hasVolume,
    isFund,
    rsiLabel,
  ]);

  // HUD: hovered bar, else the latest (inline) / last visible (fullscreen) bar
  const inlineHudIdx = hoverIndex !== null && candles[hoverIndex] ? hoverIndex : candles.length - 1;
  const fullHudIdx = fullHoverIndex !== null && candles[fullHoverIndex] ? fullHoverIndex : visibleRange(candles.length, zoomRange).end;
  const activeHoverCandle = candles[inlineHudIdx];
  const activeFullCandle = candles[fullHudIdx];
  const zoomPercent = zoomRange ? Math.round((candles.length / (zoomRange.end - zoomRange.start + 1)) * 100) : null;

  const controls: ChartControls = {
    timeframe,
    onTimeframeChange: setTimeframe,
    chartType: effectiveChartType,
    onChartTypeChange: setChartType,
    isFund,
    isMeasuring,
    onToggleMeasure: toggleMeasuring,
  };

  const placeholder = <ChartPlaceholder hasData={candles.length > 0} errorMessage={errorMessage} isLoading={isLoading} />;

  return (
    <>
      {/* Inline chart card */}
      <div className="flex flex-col bg-[#101520] rounded-2xl overflow-hidden shadow-lg">
        <ChartToolbar {...controls} onOpenFullScreen={openFullScreen} />

        {rangeMeasurement && (
          <MeasureBanner
            variant="inline"
            m={rangeMeasurement}
            hasVolume={hasVolume}
            fmtPrice={fmtPrice}
            onReset={resetMeasurement}
            onExit={exitMeasuring}
          />
        )}

        {isMeasuring && !rangeMeasurement && <MeasureHint hasStart={measureStartIdx !== null} onExit={exitMeasuring} />}

        {activeHoverCandle && !rangeMeasurement && (
          <OhlcHud
            variant="inline"
            candle={activeHoverCandle}
            timeText={fmtCandleTime(activeHoverCandle.time)}
            changePct={barChangePercent(candles, inlineHudIdx, previousClose, isFund)}
            isFund={isFund}
            hasVolume={hasVolume}
            fmtPrice={fmtPrice}
          />
        )}

        <div className="relative w-full h-[540px] bg-[#0c1018]">
          <canvas ref={canvasRef} {...inlineHandlers} className="w-full h-full block cursor-crosshair select-none" />
          {placeholder}
        </div>
      </div>

      {isFullScreen && (
        <FullscreenChart
          symbol={symbol}
          controls={controls}
          indicators={indicators}
          onToggleIndicator={toggleIndicator}
          hasVolume={hasVolume}
          zoomPercent={zoomPercent}
          onResetZoom={resetZoom}
          onClose={closeFullScreen}
          canvasRef={fullCanvasRef}
          canvasHandlers={fullHandlers}
          cursorClass={fullCursorClass}
          placeholder={placeholder}
          banner={
            rangeMeasurement && (
              <MeasureBanner variant="full" m={rangeMeasurement} hasVolume={hasVolume} fmtPrice={fmtPrice} onReset={resetMeasurement} />
            )
          }
          hud={
            activeFullCandle &&
            !rangeMeasurement && (
              <OhlcHud
                variant="full"
                candle={activeFullCandle}
                timeText={fmtCandleTime(activeFullCandle.time)}
                changePct={barChangePercent(candles, fullHudIdx, previousClose, isFund)}
                isFund={isFund}
                hasVolume={hasVolume}
                fmtPrice={fmtPrice}
              />
            )
          }
        />
      )}
    </>
  );
};
