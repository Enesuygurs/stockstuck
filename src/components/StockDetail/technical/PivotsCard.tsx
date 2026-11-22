import React from 'react';
import { TechnicalAnalysisData } from '../../../types/stock';
import { useT } from '../../../i18n';
import messages from '../../../i18n/locales/stock';
import { SlidersHorizontal } from 'lucide-react';

interface PivotsCardProps {
  /** null for flat daily-NAV series (no intraday range). */
  pivots: TechnicalAnalysisData['pivots'];
  isFund: boolean;
}

/** Classic pivot points: S2 / S1 / PIVOT / R1 / R2. */
export const PivotsCard: React.FC<PivotsCardProps> = ({ pivots, isFund }) => {
  const t = useT(messages);

  return (
    <div className="bg-[#141b27] p-3.5 rounded-xl flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/5">
        <div className="flex items-center gap-2 shrink-0">
          <SlidersHorizontal className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="font-bold text-slate-200 text-xs sm:text-sm whitespace-nowrap">{t('pivotsTitle')}</span>
        </div>
        <span className="text-xs font-mono font-bold text-slate-400 whitespace-nowrap">{t('pivotsSubtitle')}</span>
      </div>
      {pivots ? (
        <div className="grid grid-cols-5 gap-1.5 text-center font-mono text-xs">
          <div className="p-1.5 rounded-lg bg-[#101520] text-rose-400 font-semibold">
            <div className="text-[10px] text-slate-500">S2</div>
            <div>{pivots.s2}</div>
          </div>
          <div className="p-1.5 rounded-lg bg-[#101520] text-rose-400 font-semibold">
            <div className="text-[10px] text-slate-500">S1</div>
            <div>{pivots.s1}</div>
          </div>
          <div className="p-1.5 rounded-lg bg-[#1c2436] text-cyan-300 font-extrabold">
            <div className="text-[10px] text-slate-400">PIVOT</div>
            <div>{pivots.pivot}</div>
          </div>
          <div className="p-1.5 rounded-lg bg-[#101520] text-emerald-400 font-semibold">
            <div className="text-[10px] text-slate-500">R1</div>
            <div>{pivots.r1}</div>
          </div>
          <div className="p-1.5 rounded-lg bg-[#101520] text-emerald-400 font-semibold">
            <div className="text-[10px] text-slate-500">R2</div>
            <div>{pivots.r2}</div>
          </div>
        </div>
      ) : (
        <p className="text-xs text-slate-400 leading-relaxed">{isFund ? t('pivotsFund') : t('pivotsNoRange')}</p>
      )}
    </div>
  );
};
