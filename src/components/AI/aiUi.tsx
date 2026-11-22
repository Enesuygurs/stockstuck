import React from 'react';
import { useT } from '../../i18n';
import messages from '../../i18n/locales/aiTabs';
import type { QuantSignal } from '../../types/stock';

const ACTION_STYLES: Record<QuantSignal['action'], string> = {
  BUY: 'bg-emerald-500/15 text-emerald-300',
  HOLD: 'bg-slate-500/15 text-slate-300',
  SELL: 'bg-rose-500/15 text-rose-300',
};

const ACTION_LABELS: Record<QuantSignal['action'], keyof typeof messages.tr> = {
  BUY: 'actionBuy',
  HOLD: 'actionHold',
  SELL: 'actionSell',
};

/** `language` is kept for compatibility; the label follows the app language. */
export const ActionBadge: React.FC<{ action: QuantSignal['action']; language: 'tr' | 'en'; size?: 'sm' | 'md' }> = ({
  action,
  language: _language,
  size = 'md',
}) => {
  const t = useT(messages);
  return (
    <span
      className={`inline-flex items-center rounded-lg font-black font-mono tracking-wide ${ACTION_STYLES[action]} ${
        size === 'sm' ? 'px-2 py-0.5 text-[10px]' : 'px-3 py-1.5 text-sm'
      }`}
    >
      {t(ACTION_LABELS[action])}
    </span>
  );
};

/** Horizontal -100..100 score bar with a centre line. */
export const ScoreBar: React.FC<{ score: number; compact?: boolean }> = ({ score, compact }) => {
  const clamped = Math.max(-100, Math.min(100, score));
  const width = Math.abs(clamped) / 2; // % of the full bar
  const positive = clamped >= 0;
  return (
    <div className="flex items-center gap-2">
      <div className={`relative flex-1 rounded-full bg-white/[0.06] overflow-hidden ${compact ? 'h-1.5' : 'h-2'}`}>
        <div className="absolute inset-y-0 left-1/2 w-px bg-white/20" />
        <div
          className={`absolute inset-y-0 ${positive ? 'bg-emerald-400' : 'bg-rose-400'}`}
          style={positive ? { left: '50%', width: `${width}%` } : { right: '50%', width: `${width}%` }}
        />
      </div>
      <span
        className={`font-mono font-black tabular-nums ${compact ? 'text-[11px] w-9' : 'text-xs w-10'} text-right ${positive ? 'text-emerald-300' : 'text-rose-300'}`}
      >
        {clamped > 0 ? '+' : ''}
        {clamped}
      </span>
    </div>
  );
};
