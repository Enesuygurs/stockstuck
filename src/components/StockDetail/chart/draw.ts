/**
 * Canvas rendering of the price chart. The steps run in a fixed order on one context and some
 * of them rely on state left by the previous step (e.g. the RSI guide lines reuse the last line
 * width), so keep the order when editing.
 */
import type { Candle } from '../../../types/stock';
import { priceDecimals } from '../../../utils/format';
import {
  PAD,
  barWidth,
  chartGeometry,
  paneLayout,
  priceExtent,
  priceScale,
  resolveDrawType,
  type ChartGeometry,
  type PriceScale,
} from './geometry';
import type { BollingerPoint } from './indicators';
import type { BarRange, ChartDrawType } from './types';

const BG = '#0c1018';
const UP = '#10b981';
const DOWN = '#f43f5e';
const AXIS_TEXT = '#94a3b8';
const MONO_12 = '12px JetBrains Mono, monospace';
const MONO_11 = '11px JetBrains Mono, monospace';

export interface ChartOverlays {
  sma20?: (number | null)[] | null;
  sma50?: (number | null)[] | null;
  sma200?: (number | null)[] | null;
  bollinger?: (BollingerPoint | null)[] | null;
  /** When set, the RSI pane is shown. */
  rsi?: (number | null)[] | null;
}

export interface DrawChartModel {
  candles: Candle[];
  range: BarRange;
  hoverIdx: number | null;
  /** Chart type after the daily-NAV override (funds never draw candles). */
  chartType: ChartDrawType;
  isFund: boolean;
  /** Volume pane; the caller already checked the series publishes volume. */
  showVolume: boolean;
  overlays: ChartOverlays;
  /** Measurement anchor and (optional) fixed end; without an end the hover bar is used. */
  measure: { start: number | null; end: number | null };
  /** Canvas text, already translated. */
  labels: { rsi: string };
  /** Formats bare numbers (axis, measurement) with the UI language's separators. */
  formatNumber: (value: number, decimals: number) => string;
}

/** Everything the drawing steps share for one frame. */
interface Frame {
  ctx: CanvasRenderingContext2D;
  m: DrawChartModel;
  width: number;
  height: number;
  geo: ChartGeometry;
  scale: PriceScale;
  mainHeight: number;
  volumeHeight: number;
  rsiHeight: number;
  bodyWidth: number;
}

/** Resizes the backing store to the CSS size × devicePixelRatio and clears it. Returns null when hidden. */
function prepareCanvas(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const rect = canvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return null;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, rect.width, rect.height);
  return { ctx, width: rect.width, height: rect.height };
}

function drawPriceGrid({ ctx, m, width, scale }: Frame) {
  const axisDecimals = priceDecimals(scale.max, { isFund: m.isFund });
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.lineWidth = 1;
  const gridSteps = 5;
  for (let i = 0; i <= gridSteps; i++) {
    const priceVal = scale.min + (i / gridSteps) * (scale.max - scale.min);
    const y = scale.yForPrice(priceVal);
    ctx.beginPath();
    ctx.moveTo(PAD.left, y);
    ctx.lineTo(width - PAD.right, y);
    ctx.stroke();

    ctx.fillStyle = AXIS_TEXT;
    ctx.font = MONO_12;
    ctx.textAlign = 'left';
    ctx.fillText(m.formatNumber(priceVal, axisDecimals), width - PAD.right + 8, y + 4);
  }
}

function drawBollinger({ ctx, m, geo, scale }: Frame, bands: (BollingerPoint | null)[]) {
  const { start, end } = m.range;
  const band = (pick: (p: BollingerPoint) => number) => {
    for (let i = start; i <= end; i++) {
      const p = bands[i];
      if (!p) continue;
      const x = geo.xForIndex(i);
      const y = scale.yForPrice(pick(p));
      if (i === start || !bands[i - 1]) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  };

  ctx.beginPath();
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.3)';
  ctx.lineWidth = 1.2;
  band((p) => p.upper);

  ctx.beginPath();
  band((p) => p.lower);
}

/** Polyline through the non-null values of a series (moving averages, RSI). */
function strokeSeries(
  ctx: CanvasRenderingContext2D,
  range: BarRange,
  series: (number | null)[],
  x: (i: number) => number,
  y: (v: number) => number,
) {
  let started = false;
  for (let i = range.start; i <= range.end; i++) {
    const v = series[i];
    if (v === null || v === undefined) continue;
    if (!started) {
      ctx.moveTo(x(i), y(v));
      started = true;
    } else {
      ctx.lineTo(x(i), y(v));
    }
  }
  ctx.stroke();
}

function drawMovingAverage({ ctx, m, geo, scale }: Frame, series: (number | null)[], color: string) {
  ctx.beginPath();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.6;
  strokeSeries(ctx, m.range, series, geo.xForIndex, scale.yForPrice);
}

function drawCandles({ ctx, m, geo, scale, bodyWidth }: Frame) {
  for (let idx = m.range.start; idx <= m.range.end; idx++) {
    const c = m.candles[idx];
    const color = c.close >= c.open ? UP : DOWN;
    const x = geo.xForIndex(idx);
    const yOpen = scale.yForPrice(c.open);
    const yClose = scale.yForPrice(c.close);

    ctx.strokeStyle = color;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x, scale.yForPrice(c.high));
    ctx.lineTo(x, scale.yForPrice(c.low));
    ctx.stroke();

    ctx.fillStyle = color;
    const bodyTop = Math.min(yOpen, yClose);
    const bodyHeight = Math.max(1.5, Math.abs(yOpen - yClose));
    ctx.fillRect(x - bodyWidth / 2, bodyTop, bodyWidth, bodyHeight);
  }
}

/** Close-price path from the first to the last visible bar (the caller begins the path). */
function traceCloses({ ctx, m, geo, scale }: Frame) {
  const { start, end } = m.range;
  ctx.moveTo(geo.xForIndex(start), scale.yForPrice(m.candles[start].close));
  for (let i = start + 1; i <= end; i++) {
    ctx.lineTo(geo.xForIndex(i), scale.yForPrice(m.candles[i].close));
  }
}

function drawArea(f: Frame) {
  const { ctx, m, geo, mainHeight } = f;
  ctx.beginPath();
  traceCloses(f);

  const bottomY = PAD.top + mainHeight;
  ctx.lineTo(geo.xForIndex(m.range.end), bottomY);
  ctx.lineTo(geo.xForIndex(m.range.start), bottomY);
  ctx.closePath();

  const gradient = ctx.createLinearGradient(0, PAD.top, 0, bottomY);
  gradient.addColorStop(0, 'rgba(16, 185, 129, 0.28)');
  gradient.addColorStop(1, 'rgba(16, 185, 129, 0.00)');
  ctx.fillStyle = gradient;
  ctx.fill();

  ctx.beginPath();
  traceCloses(f);
  ctx.strokeStyle = UP;
  ctx.lineWidth = 2.2;
  ctx.stroke();
}

function drawLine(f: Frame) {
  const { ctx, geo } = f;
  ctx.beginPath();
  traceCloses(f);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = geo.slot < 2 ? 1.6 : 2.2;
  ctx.stroke();
}

function drawVolume({ ctx, m, geo, mainHeight, volumeHeight, bodyWidth }: Frame) {
  const { start, end } = m.range;
  const volTop = PAD.top + mainHeight + 10;
  const volDrawHeight = volumeHeight - 15;
  let maxVolume = 0;
  for (let i = start; i <= end; i++) maxVolume = Math.max(maxVolume, m.candles[i].volume || 0);
  maxVolume = maxVolume || 1;

  for (let idx = start; idx <= end; idx++) {
    const c = m.candles[idx];
    const x = geo.xForIndex(idx);
    const barH = ((c.volume || 0) / maxVolume) * volDrawHeight;
    const y = volTop + volDrawHeight - barH;

    ctx.fillStyle = c.close >= c.open ? 'rgba(16, 185, 129, 0.45)' : 'rgba(244, 63, 94, 0.45)';
    ctx.fillRect(x - bodyWidth / 2, y, bodyWidth, barH);
  }
}

function drawRsiPane({ ctx, m, width, geo, mainHeight, volumeHeight, rsiHeight }: Frame, rsi: (number | null)[]) {
  const rsiTop = PAD.top + mainHeight + (m.showVolume ? volumeHeight : 0) + 12;
  const rsiDrawHeight = rsiHeight - 20;
  const yFor = (v: number) => rsiTop + (1 - v / 100) * rsiDrawHeight;

  // The separator and 70/30 guides keep the line width left by the price series.
  const hLine = (y: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(PAD.left, y);
    ctx.lineTo(width - PAD.right, y);
    ctx.stroke();
  };
  hLine(rsiTop - 5, 'rgba(255, 255, 255, 0.06)');
  const y70 = yFor(70);
  const y30 = yFor(30);
  hLine(y70, 'rgba(244, 63, 94, 0.3)');
  hLine(y30, 'rgba(16, 185, 129, 0.3)');

  ctx.fillStyle = AXIS_TEXT;
  ctx.font = MONO_11;
  ctx.fillText('70', width - PAD.right + 6, y70 + 4);
  ctx.fillText('30', width - PAD.right + 6, y30 + 4);

  ctx.beginPath();
  ctx.strokeStyle = '#a855f7';
  ctx.lineWidth = 1.8;
  strokeSeries(ctx, m.range, rsi, geo.xForIndex, yFor);

  ctx.fillStyle = '#c084fc';
  ctx.font = MONO_11;
  ctx.fillText(m.labels.rsi, PAD.left, rsiTop + 10);
}

function drawMeasurement({ ctx, m, width, geo, scale, mainHeight }: Frame) {
  const { candles, measure, range, hoverIdx } = m;
  if (measure.start === null || !candles[measure.start]) return;
  const activeEnd = measure.end !== null ? measure.end : hoverIdx;
  if (activeEnd === null || !candles[activeEnd]) return;

  const minI = Math.min(measure.start, activeEnd);
  const maxI = Math.max(measure.start, activeEnd);
  // Only draw when the measured span overlaps the visible bars.
  if (maxI < range.start || minI > range.end) return;

  const slot = geo.slot;
  const x1 = geo.xForIndex(Math.max(range.start, minI));
  const x2 = geo.xForIndex(Math.min(range.end, maxI));
  const cStart = candles[minI]; // chronological start
  const cEnd = candles[maxI]; // chronological end
  const isUp = cEnd.close >= cStart.close;
  const color = isUp ? UP : DOWN;
  const bgRgba = isUp ? 'rgba(16, 185, 129, ' : 'rgba(244, 63, 94, ';

  // Shaded range
  ctx.fillStyle = `${bgRgba}0.14)`;
  ctx.fillRect(x1 - slot / 2, PAD.top, x2 - x1 + slot, mainHeight);

  // Dashed boundaries
  ctx.strokeStyle = `${bgRgba}0.7)`;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(x1 - slot / 2, PAD.top);
  ctx.lineTo(x1 - slot / 2, PAD.top + mainHeight);
  ctx.moveTo(x2 + slot / 2, PAD.top);
  ctx.lineTo(x2 + slot / 2, PAD.top + mainHeight);
  ctx.stroke();

  // Slope line, always left (earlier) to right (later)
  const yStart = scale.yForPrice(cStart.close);
  const yEnd = scale.yForPrice(cEnd.close);
  ctx.beginPath();
  ctx.setLineDash([]);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.moveTo(x1, yStart);
  ctx.lineTo(x2, yEnd);
  ctx.stroke();

  // Start marker
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(x1, yStart, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // End marker
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x2, yEnd, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Floating pill with the change
  const diffP = cEnd.close - cStart.close;
  const diffPct = cStart.close > 0 ? (diffP / cStart.close) * 100 : 0;
  const diffDecimals = priceDecimals(cStart.close, { isFund: m.isFund });
  const sign = isUp ? '+' : '';
  const pillText = `${sign}${m.formatNumber(diffP, diffDecimals)} (${sign}${m.formatNumber(diffPct, 2)}%)`;

  ctx.font = 'bold 12px JetBrains Mono, monospace';
  const pillW = ctx.measureText(pillText).width + 20;
  const pillH = 24;
  const midX = Math.max(PAD.left + pillW / 2, Math.min(width - PAD.right - pillW / 2, (x1 + x2) / 2));
  const midY = Math.max(PAD.top + pillH / 2, Math.min(PAD.top + mainHeight - pillH / 2, (yStart + yEnd) / 2 - 18));

  ctx.fillStyle = isUp ? 'rgba(6, 78, 59, 0.95)' : 'rgba(136, 19, 55, 0.95)';
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(midX - pillW / 2, midY - pillH / 2, pillW, pillH, 6);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(pillText, midX, midY);
}

function drawCrosshair({ ctx, m, width, height, geo, scale }: Frame) {
  const idx = m.hoverIdx;
  if (idx === null || idx < m.range.start || idx > m.range.end || !m.candles[idx]) return;
  const x = geo.xForIndex(idx);
  const y = scale.yForPrice(m.candles[idx].close);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.setLineDash([3, 3]);
  ctx.lineWidth = 1;

  ctx.beginPath();
  ctx.moveTo(x, PAD.top);
  ctx.lineTo(x, height - PAD.bottom);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(PAD.left, y);
  ctx.lineTo(width - PAD.right, y);
  ctx.stroke();
  ctx.setLineDash([]);
}

/** Renders one full frame (grid, overlays, price series, sub-panes, measurement, crosshair). */
export function drawChart(canvas: HTMLCanvasElement, m: DrawChartModel): void {
  const prepared = prepareCanvas(canvas);
  if (!prepared || m.candles.length === 0) return;
  const { ctx, width, height } = prepared;

  const { start, end } = m.range;
  if (!m.candles[start] || end < start) return;

  const { overlays } = m;
  const { mainHeight, volumeHeight, rsiHeight } = paneLayout(height, { volume: m.showVolume, rsi: !!overlays.rsi });
  const { low, high } = priceExtent(m.candles, start, end);
  const geo = chartGeometry(width, start, end);
  const frame: Frame = {
    ctx,
    m,
    width,
    height,
    geo,
    scale: priceScale(low, high, PAD.top, mainHeight),
    mainHeight,
    volumeHeight,
    rsiHeight,
    bodyWidth: barWidth(geo.slot),
  };

  drawPriceGrid(frame);
  if (overlays.bollinger) drawBollinger(frame, overlays.bollinger);
  if (overlays.sma20) drawMovingAverage(frame, overlays.sma20, '#38bdf8');
  if (overlays.sma50) drawMovingAverage(frame, overlays.sma50, '#f59e0b');
  if (overlays.sma200) drawMovingAverage(frame, overlays.sma200, '#a855f7');

  const drawType = resolveDrawType(m.chartType, geo.slot);
  if (drawType === 'candlestick') drawCandles(frame);
  else if (drawType === 'area') drawArea(frame);
  else drawLine(frame);

  if (m.showVolume) drawVolume(frame);
  if (overlays.rsi) drawRsiPane(frame, overlays.rsi);
  drawMeasurement(frame);
  drawCrosshair(frame);
}
