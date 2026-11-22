import React, { useEffect, useMemo, useRef, useState } from 'react';

export interface LineSeries {
  name: string;
  color: string;
  points: { x: number; y: number }[];
  dashed?: boolean;
}

interface Props {
  series: LineSeries[];
  height?: number;
  formatY?: (v: number) => string;
  formatX?: (x: number) => string;
  emptyText?: string;
}

const PAD = { top: 12, right: 12, bottom: 24, left: 64 };

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => setWidth(Math.floor(entries[0].contentRect.width)));
    ro.observe(el);
    setWidth(Math.floor(el.getBoundingClientRect().width));
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Dependency-free responsive SVG line chart with a hover crosshair. */
export const LineChart: React.FC<Props> = ({
  series,
  height = 260,
  formatY = (v) => v.toFixed(2),
  formatX = (x) => String(x),
  emptyText = '-',
}) => {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);

  const geometry = useMemo(() => {
    const all = series.flatMap((s) => s.points);
    if (all.length < 2 || width < 80) return null;
    let minX = Infinity,
      maxX = -Infinity,
      minY = Infinity,
      maxY = -Infinity;
    for (const p of all) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    if (minY === maxY) {
      minY -= 1;
      maxY += 1;
    }
    const padY = (maxY - minY) * 0.06;
    minY -= padY;
    maxY += padY;
    const w = width - PAD.left - PAD.right;
    const h = height - PAD.top - PAD.bottom;
    const sx = (x: number) => PAD.left + (maxX === minX ? 0 : ((x - minX) / (maxX - minX)) * w);
    const sy = (y: number) => PAD.top + h - ((y - minY) / (maxY - minY)) * h;
    const paths = series.map((s) => s.points.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(''));
    const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => minY + (maxY - minY) * t);
    const xTicks = [0, 0.5, 1].map((t) => minX + (maxX - minX) * t);
    return { sx, sy, paths, ticks, xTicks, minX, maxX, w };
  }, [series, width, height]);

  const base = series[0]?.points || [];

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!geometry || base.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const ratio = Math.min(1, Math.max(0, (px - PAD.left) / geometry.w));
    const target = geometry.minX + ratio * (geometry.maxX - geometry.minX);
    let best = 0;
    for (let i = 1; i < base.length; i++) if (Math.abs(base[i].x - target) < Math.abs(base[best].x - target)) best = i;
    setHover(best);
  };

  return (
    <div ref={ref} className="w-full relative select-none" style={{ height }}>
      {!geometry ? (
        <div className="h-full flex items-center justify-center text-xs text-slate-500">{emptyText}</div>
      ) : (
        <svg width={width} height={height} onMouseMove={onMove} onMouseLeave={() => setHover(null)} className="block">
          {geometry.ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={width - PAD.right} y1={geometry.sy(t)} y2={geometry.sy(t)} stroke="rgba(255,255,255,0.06)" />
              <text
                x={PAD.left - 8}
                y={geometry.sy(t) + 3}
                textAnchor="end"
                fontSize="10"
                fill="#64748b"
                fontFamily="JetBrains Mono, monospace"
              >
                {formatY(t)}
              </text>
            </g>
          ))}
          {geometry.xTicks.map((x, i) => (
            <text
              key={x}
              x={geometry.sx(x)}
              y={height - 6}
              textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}
              fontSize="10"
              fill="#64748b"
              fontFamily="JetBrains Mono, monospace"
            >
              {formatX(x)}
            </text>
          ))}
          {series.map((s, i) => (
            <path
              key={s.name}
              d={geometry.paths[i]}
              fill="none"
              stroke={s.color}
              strokeWidth={1.75}
              strokeDasharray={s.dashed ? '4 4' : undefined}
            />
          ))}
          {hover !== null && base[hover] && (
            <g>
              <line
                x1={geometry.sx(base[hover].x)}
                x2={geometry.sx(base[hover].x)}
                y1={PAD.top}
                y2={height - PAD.bottom}
                stroke="rgba(255,255,255,0.25)"
              />
              {series.map(
                (s) =>
                  s.points[hover] && (
                    <circle key={s.name} cx={geometry.sx(s.points[hover].x)} cy={geometry.sy(s.points[hover].y)} r={3} fill={s.color} />
                  ),
              )}
            </g>
          )}
        </svg>
      )}
      {geometry && hover !== null && base[hover] && (
        <div
          className="absolute top-2 pointer-events-none bg-[#0c1018]/95 rounded-lg px-2.5 py-1.5 text-[11px] font-mono shadow-lg"
          style={geometry.sx(base[hover].x) > width / 2 ? { left: PAD.left + 4 } : { right: PAD.right + 4 }}
        >
          <div className="text-slate-400 mb-0.5">{formatX(base[hover].x)}</div>
          {series.map(
            (s) =>
              s.points[hover] && (
                <div key={s.name} className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full" style={{ background: s.color }} />
                  <span className="text-slate-400">{s.name}:</span>
                  <span className="text-white font-bold">{formatY(s.points[hover].y)}</span>
                </div>
              ),
          )}
        </div>
      )}
      {series.length > 1 && geometry && (
        <div className="absolute bottom-6 right-4 flex gap-3 text-[10px] font-bold">
          {series.map((s) => (
            <span key={s.name} className="flex items-center gap-1 text-slate-400">
              <span className="w-3 h-0.5" style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
