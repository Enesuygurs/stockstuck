import React from 'react';
import { useT } from '../../../i18n';
import messages from '../../../i18n/locales/stock';
import { GAUGE_CX as cx, GAUGE_CY as cy, needlePath, zoneDivider } from './gaugeGeometry';

interface GaugeDialProps {
  score: number;
  /** Rating text in the UI language. */
  ratingLabel: string;
  /** 0 = strong sell ... 4 = strong buy. */
  activeZoneIndex: number;
  isBuy: boolean;
  isSell: boolean;
}

/** Speedometer dial, verdict + score and the 5-zone segmented bar. */
export const GaugeDial: React.FC<GaugeDialProps> = ({ score, ratingLabel, activeZoneIndex, isBuy, isSell }) => {
  const t = useT(messages);

  // 5 zones; dividers sit at scores 20 / 40 / 60 / 80 (angles 144 / 108 / 72 / 36 degrees)
  const zones = [
    { key: 'strong-sell', label: t('ratingStrongSell'), activeClass: 'bg-rose-500/20 text-rose-400 font-black' },
    { key: 'sell', label: t('ratingSell'), activeClass: 'bg-orange-500/20 text-orange-400 font-black' },
    { key: 'neutral', label: t('ratingNeutral'), activeClass: 'bg-amber-500/20 text-amber-400 font-black' },
    { key: 'buy', label: t('ratingBuy'), activeClass: 'bg-emerald-500/20 text-emerald-400 font-black' },
    { key: 'strong-buy', label: t('ratingStrongBuy'), activeClass: 'bg-emerald-500/25 text-emerald-300 font-black' },
  ];

  const activeColor = isBuy ? '#10b981' : isSell ? '#f43f5e' : '#f59e0b';

  return (
    <div className="flex flex-col items-center justify-center pt-2 pb-1">
      <div className="relative w-72 h-36 flex items-center justify-center">
        <svg className="w-full h-full" viewBox="0 0 280 145">
          <defs>
            {/* Ultra-smooth continuous gradient track */}
            <linearGradient id="smoothGaugeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#f43f5e" />
              <stop offset="25%" stopColor="#fb923c" />
              <stop offset="50%" stopColor="#facc15" />
              <stop offset="75%" stopColor="#34d399" />
              <stop offset="100%" stopColor="#10b981" />
            </linearGradient>

            {/* Subtle drop shadow for needle */}
            <filter id="gaugeShadow" x="-30%" y="-30%" width="160%" height="160%">
              <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#000000" floodOpacity="0.7" />
            </filter>
          </defs>

          {/* Dark Track Foundation */}
          <path d="M 56 116 A 84 84 0 0 1 224 116" fill="none" stroke="#161e2c" strokeWidth="13" strokeLinecap="round" />

          {/* Continuous Smooth Gradient Arc */}
          <path d="M 56 116 A 84 84 0 0 1 224 116" fill="none" stroke="url(#smoothGaugeGrad)" strokeWidth="13" strokeLinecap="round" />

          {/* Dividers between the 5 zones, at scores 20 / 40 / 60 / 80 */}
          {[20, 40, 60, 80].map((bandScore) => {
            const { x1, y1, x2, y2 } = zoneDivider(bandScore);
            return <line key={bandScore} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#101520" strokeWidth="3.5" strokeLinecap="butt" />;
          })}

          {/* Counter-weighted Chronograph Needle with Shadow */}
          <path d={needlePath(score)} fill="#ffffff" filter="url(#gaugeShadow)" />

          {/* Center Chronograph Multi-Ring Pivot Hub */}
          <circle cx={cx} cy={cy} r="13" fill="#0c1018" stroke="#253248" strokeWidth="2.5" />
          <circle cx={cx} cy={cy} r="7" fill={activeColor} />
          <circle cx={cx} cy={cy} r="3" fill="#ffffff" />
        </svg>
      </div>

      {/* Center Verdict & Score */}
      <div className="flex flex-col items-center justify-center -mt-2 mb-3">
        <span
          className={`text-xl sm:text-2xl font-black tracking-wider ${isBuy ? 'text-emerald-400' : isSell ? 'text-rose-400' : 'text-amber-400'}`}
        >
          {ratingLabel}
        </span>
        <span className="text-[11px] font-mono font-bold text-slate-400 mt-0.5">
          {t('consensusScore')}: <strong className="text-white font-black">{score}</strong> / 100
        </span>
      </div>

      {/* Unified Single Segmented Control Bar (Borderless) */}
      <div className="w-full max-w-sm bg-[#0c1018] p-1 rounded-xl grid grid-cols-5 gap-1 text-center text-[10px] font-mono font-bold shadow-inner">
        {zones.map((z, idx) => {
          const isActive = activeZoneIndex === idx;
          return (
            <div
              key={z.key}
              className={`py-1.5 px-0.5 rounded-lg transition-all flex items-center justify-center text-center ${
                isActive ? z.activeClass : 'text-slate-400 hover:text-slate-200 bg-transparent'
              }`}
            >
              {z.label}
            </div>
          );
        })}
      </div>
    </div>
  );
};
