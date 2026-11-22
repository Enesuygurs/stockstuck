import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LineChart, Loader2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useT } from '../../i18n';
import common from '../../i18n/locales/common';
import messages from '../../i18n/locales/portfolio';
import { displaySymbol } from '../../utils/assetUrl';
import { formatDate, formatPercent, formatPrice } from '../../utils/format';
import { dateKeyToMs, type EquityPoint } from './portfolioMath';
import { formatShortDate, pnlColor } from './portfolioUi';
import { EQUITY_TIMEFRAMES, useEquityCurve, type EquityTimeframe } from './useEquityCurve';

const PADDING = { top: 25, right: 70, bottom: 30, left: 20 };

/** Axis label for a TRY P&L amount (k / M abbreviations are the same in both languages). */
function formatPnlAxis(val: number): string {
  const sign = val > 0 ? '+' : val < 0 ? '-' : '';
  const abs = Math.abs(val);
  if (abs >= 1000000) return `${sign}₺${(abs / 1000000).toFixed(1)}M`;
  if (abs >= 1000) return `${sign}₺${(abs / 1000).toFixed(1)}k`;
  return `${sign}₺${abs.toFixed(0)}`;
}

/** Draws the curve (or `emptyMessage` when there are fewer than two points) onto the canvas. */
function drawEquityCurve(
  canvas: HTMLCanvasElement,
  points: EquityPoint[],
  labels: string[],
  hoverIdx: number | null,
  emptyMessage: string,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  ctx.scale(dpr, dpr);

  const width = rect.width;
  const height = rect.height;
  const padding = PADDING;

  ctx.fillStyle = '#0c1018';
  ctx.fillRect(0, 0, width, height);

  if (points.length < 2) {
    ctx.fillStyle = '#64748b';
    ctx.font = '13px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(emptyMessage, width / 2, height / 2);
    return;
  }

  const values = points.map((p) => p.value);
  let minVal = Math.min(...values);
  let maxVal = Math.max(...values);
  if (minVal > 0) minVal = 0;
  if (maxVal < 0) maxVal = 0;
  const range = maxVal - minVal || 10;
  minVal -= range * 0.12;
  maxVal += range * 0.12;

  const chartW = width - padding.left - padding.right;
  const chartH = height - padding.top - padding.bottom;
  const getY = (v: number) => padding.top + (1 - (v - minVal) / (maxVal - minVal)) * chartH;
  const getX = (idx: number) => padding.left + (idx / (points.length - 1)) * chartW;

  // Grid lines
  const gridSteps = 4;
  for (let i = 0; i <= gridSteps; i++) {
    const val = minVal + (i / gridSteps) * (maxVal - minVal);
    const y = getY(val);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padding.left, y);
    ctx.lineTo(width - padding.right, y);
    ctx.stroke();

    ctx.fillStyle = '#94a3b8';
    ctx.font = '11px JetBrains Mono, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(formatPnlAxis(val), width - padding.right + 8, y + 4);
  }

  // Zero line (baseline)
  if (minVal <= 0 && maxVal >= 0) {
    const zeroY = getY(0);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(padding.left, zeroY);
    ctx.lineTo(width - padding.right, zeroY);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const lastVal = points[points.length - 1]?.value || 0;
  const isOverallPos = lastVal >= 0;
  const lineColor = isOverallPos ? '#10b981' : '#f43f5e';
  const gradientTop = isOverallPos ? 'rgba(16, 185, 129, 0.25)' : 'rgba(244, 63, 94, 0.25)';

  // Gradient area
  const gradient = ctx.createLinearGradient(0, padding.top, 0, height - padding.bottom);
  gradient.addColorStop(0, gradientTop);
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0.0)');

  ctx.beginPath();
  ctx.moveTo(getX(0), getY(points[0].value));
  for (let i = 1; i < points.length; i++) ctx.lineTo(getX(i), getY(points[i].value));
  ctx.lineTo(getX(points.length - 1), height - padding.bottom);
  ctx.lineTo(getX(0), height - padding.bottom);
  ctx.closePath();
  ctx.fillStyle = gradient;
  ctx.fill();

  // Curve line
  ctx.beginPath();
  ctx.moveTo(getX(0), getY(points[0].value));
  for (let i = 1; i < points.length; i++) ctx.lineTo(getX(i), getY(points[i].value));
  ctx.strokeStyle = lineColor;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Date x-axis labels
  const stepLabel = Math.max(1, Math.floor(points.length / 5));
  ctx.fillStyle = '#64748b';
  ctx.font = '10px JetBrains Mono, monospace';
  ctx.textAlign = 'center';
  for (let i = 0; i < points.length; i += stepLabel) ctx.fillText(labels[i] ?? '', getX(i), height - 8);

  // Hover crosshair & point
  if (hoverIdx !== null && points[hoverIdx]) {
    const activeX = getX(hoverIdx);
    const activeY = getY(points[hoverIdx].value);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(activeX, padding.top);
    ctx.lineTo(activeX, height - padding.bottom);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.arc(activeX, activeY, 5, 0, Math.PI * 2);
    ctx.fillStyle = lineColor;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

interface EquityCurveChartProps {
  usdTryRate: number | null;
  hasUsdActivity: boolean;
}

/** Realized + unrealized P&L of the whole portfolio over time, in TRY. */
export const EquityCurveChart: React.FC<EquityCurveChartProps> = ({ usdTryRate, hasUsdActivity }) => {
  const { portfolio, tradeHistory, language } = useApp();
  const t = useT(messages);
  const tc = useT(common);

  const [timeframe, setTimeframe] = useState<EquityTimeframe>('1M');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const { points, noPriceHistory, unconvertible, loading } = useEquityCurve(portfolio, tradeHistory, timeframe, usdTryRate);
  const hasActivity = portfolio.length > 0 || tradeHistory.length > 0;

  const axisLabels = useMemo(
    () => points.map((p) => (p.dateKey ? formatShortDate(dateKeyToMs(p.dateKey), language) : t('equityStart'))),
    [points, language, t],
  );
  const emptyMessage = !hasActivity ? t('equityEmpty') : loading ? t('equityCalculating') : t('equityUnavailable');

  useEffect(() => {
    if (canvasRef.current) drawEquityCurve(canvasRef.current, points, axisLabels, hoverIdx, emptyMessage);
  }, [points, axisLabels, hoverIdx, emptyMessage]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas || points.length < 2) return;
    const rect = canvas.getBoundingClientRect();
    const chartW = rect.width - PADDING.left - PADDING.right;
    const x = e.clientX - rect.left - PADDING.left;
    const ratio = Math.max(0, Math.min(1, x / chartW));
    setHoverIdx(Math.round(ratio * (points.length - 1)));
  };

  const fxNote = t('atTodayRate');
  const hovered = hoverIdx !== null ? points[hoverIdx] : undefined;

  return (
    <div className="xl:col-span-7 bg-[#101520] p-5 rounded-2xl shadow-lg flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <LineChart className="w-5 h-5 text-emerald-400" />
            <h3 className="font-bold text-base text-white">{t('equityTitle')}</h3>
            {loading && <Loader2 className="w-4 h-4 text-slate-400 animate-spin" />}
          </div>
          <p className="text-[11px] text-slate-400 leading-tight">
            {t('equitySubtitle')}
            {hasUsdActivity && usdTryRate !== null && ` · ${t('equityUsdNote', { rate: formatPrice(usdTryRate, 'TRY', { decimals: 4 }) })}`}
            {unconvertible.length > 0 && ` · ${t('equityExcludedNoFx', { symbols: unconvertible.map(displaySymbol).join(', ') })}`}
            {noPriceHistory.length > 0 && ` · ${t('equityNoHistory', { symbols: noPriceHistory.map(displaySymbol).join(', ') })}`}
          </p>
        </div>

        <div className="flex items-center bg-[#161d2c] p-0.5 rounded-xl text-xs font-mono font-bold">
          {EQUITY_TIMEFRAMES.map((tf) => (
            <button
              key={tf}
              onClick={() => setTimeframe(tf)}
              className={`px-3 py-1.5 rounded-lg transition ${
                timeframe === tf ? 'bg-[#222c3f] text-emerald-400 font-extrabold shadow-sm' : 'text-slate-400 hover:text-white'
              }`}
            >
              {tf}
            </button>
          ))}
        </div>
      </div>

      <div className="relative w-full h-[300px] bg-[#0c1018] rounded-xl overflow-hidden">
        {hovered && (
          <div className="absolute top-3 left-4 z-10 bg-[#141b27]/90 backdrop-blur-md px-3.5 py-2 rounded-xl flex items-center gap-4 text-xs font-mono shadow-xl pointer-events-none">
            <div>
              <span className="text-slate-400 block text-[10px]">{tc('date')}</span>
              <span className="text-white font-bold">
                {hovered.dateKey ? formatDate(dateKeyToMs(hovered.dateKey), language) : t('equityStart')}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block text-[10px]">
                {t('netPnl')}
                {hasUsdActivity ? ` (${fxNote})` : ''}
              </span>
              <span className={`font-black ${pnlColor(hovered.value)}`}>
                {formatPrice(hovered.value, 'TRY', { decimals: 2, signed: true })}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block text-[10px]">{t('returnPct')}</span>
              <span className={`font-black ${pnlColor(hovered.pnlPct)}`}>{formatPercent(hovered.pnlPct)}</span>
            </div>
          </div>
        )}
        <canvas
          ref={canvasRef}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverIdx(null)}
          className="w-full h-full block cursor-crosshair"
        />
      </div>
    </div>
  );
};
