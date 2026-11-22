import React from 'react';
import { TechnicalAnalysisData } from '../../../types/stock';
import { useT } from '../../../i18n';
import messages from '../../../i18n/locales/stock';
import { FileText } from 'lucide-react';
import { fmtNum } from './format';

interface TechnicalSummaryProps {
  outlook: TechnicalAnalysisData['outlook'];
  /** UI language is Turkish. */
  tr: boolean;
  fmtPx: (v: number | null | undefined) => string;
}

/** Technical Summary (template text generated from the indicators) with example stop / target / R:R. */
export const TechnicalSummary: React.FC<TechnicalSummaryProps> = ({ outlook, tr, fmtPx }) => {
  const t = useT(messages);

  const trendLabel = {
    UP: t('trendUp'),
    DOWN: t('trendDown'),
    SIDEWAYS: t('trendSideways'),
  }[outlook.trend];
  const trendClass =
    outlook.trend === 'UP'
      ? 'bg-emerald-500/15 text-emerald-400'
      : outlook.trend === 'DOWN'
        ? 'bg-rose-500/15 text-rose-400'
        : 'bg-slate-500/15 text-slate-300';

  return (
    <div className="bg-[#141b27] p-3.5 rounded-xl flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/5">
        <div className="flex items-center gap-2 shrink-0">
          <FileText className="w-4 h-4 text-sky-400 shrink-0" />
          <span className="font-bold text-slate-200 text-xs sm:text-sm whitespace-nowrap">{t('summaryTitle')}</span>
        </div>
        <span className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold whitespace-nowrap ${trendClass}`}>
          {t('trendLabel', { trend: trendLabel })}
        </span>
      </div>
      <p className="text-xs text-slate-300 leading-relaxed">{tr ? outlook.textTr : outlook.textEn}</p>
      <div className="grid grid-cols-3 gap-1.5 text-center font-mono text-[11px]">
        <div className="p-1.5 rounded-lg bg-[#101520]">
          <div className="text-[10px] text-slate-500 font-sans">{t('exampleStop')}</div>
          <div className="text-rose-300 font-bold">{fmtPx(outlook.stopLoss)}</div>
        </div>
        <div className="p-1.5 rounded-lg bg-[#101520]">
          <div className="text-[10px] text-slate-500 font-sans">{t('exampleTarget')}</div>
          <div className="text-emerald-300 font-bold">{fmtPx(outlook.target)}</div>
        </div>
        <div className="p-1.5 rounded-lg bg-[#101520]">
          <div className="text-[10px] text-slate-500 font-sans">{t('riskReward')}</div>
          <div className="text-slate-200 font-bold">1:{fmtNum(outlook.riskReward)}</div>
        </div>
      </div>
      <p className="text-[10px] text-slate-500 leading-relaxed">{t('summaryDisclaimer')}</p>
    </div>
  );
};
