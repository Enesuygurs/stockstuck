import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { useApp } from '../../../context/AppContext';
import { useT } from '../../../i18n';
import common from '../../../i18n/locales/common';
import messages from '../../../i18n/locales/stock';
import type { Candle } from '../../../types/stock';
import { formatPercent } from '../../../utils/format';
import { formatNumber } from '../../../utils/format';
import type { ToolbarVariant } from './ChartToolbar';
import type { PriceFormatter } from './types';

interface OhlcHudProps {
  variant: ToolbarVariant;
  candle: Candle;
  /** Formatted bar time. */
  timeText: string;
  /** % change vs the previous close, or null when unknown. */
  changePct: number | null;
  isFund: boolean;
  hasVolume: boolean;
  fmtPrice: PriceFormatter;
}

/** OHLC / volume / change of the hovered (or latest) bar. Daily-NAV funds show the single NAV price. */
export const OhlcHud: React.FC<OhlcHudProps> = ({ variant, candle: c, timeText, changePct, isFund, hasVolume, fmtPrice }) => {
  const { language } = useApp();
  const t = useT(messages);
  const tc = useT(common);
  const inline = variant === 'inline';

  const ohlc = isFund ? (
    <span>
      {t('navPrice')}: <b className="text-cyan-300">{fmtPrice(c.close)}</b>
    </span>
  ) : (
    <>
      <span>
        {t('open')}: <b className="text-white">{fmtPrice(c.open)}</b>
      </span>
      <span>
        {t('high')}: <b className="text-emerald-400">{fmtPrice(c.high)}</b>
      </span>
      <span>
        {t('low')}: <b className="text-rose-400">{fmtPrice(c.low)}</b>
      </span>
      <span>
        {t('close')}: <b className="text-cyan-300">{fmtPrice(c.close)}</b>
      </span>
    </>
  );

  const weight = inline ? 'font-bold' : 'font-black';
  const change =
    changePct === null ? (
      <span className={`${weight} text-slate-400`}>-</span>
    ) : (
      <span className={`${weight} ${changePct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`} title={t('vsPreviousClose')}>
        {formatPercent(changePct)}
      </span>
    );

  const volume = hasVolume && (
    <span className={inline ? 'text-slate-300' : undefined}>
      {tc('volume')}: <b className="text-white">{c.volume ? formatNumber(c.volume, language) : '-'}</b>
    </span>
  );

  return inline ? (
    <div className="flex flex-wrap items-center justify-between px-4 py-2.5 bg-[#0e131d] text-xs sm:text-sm font-mono">
      <div className="flex items-center gap-4 text-slate-300">
        <span>{timeText}</span>
        {ohlc}
      </div>
      <div className="flex items-center gap-4">
        {volume}
        {change}
      </div>
    </div>
  ) : (
    <div className="flex flex-wrap items-center justify-between py-2 px-3 text-xs sm:text-sm font-mono text-slate-300 bg-[#0c1018] rounded-t-xl mt-2">
      <div className="flex items-center gap-4">
        <span>
          {tc('date')}: <b className="text-white">{timeText}</b>
        </span>
        {ohlc}
      </div>
      <div className="flex items-center gap-4">
        {volume}
        {change}
      </div>
    </div>
  );
};

/** Overlay over an empty canvas: load error, loading, or no data for the range. */
export const ChartPlaceholder: React.FC<{ hasData: boolean; errorMessage: string | null; isLoading: boolean }> = ({
  hasData,
  errorMessage,
  isLoading,
}) => {
  const t = useT(messages);
  if (hasData) return null;

  let content: React.ReactNode;
  if (errorMessage) {
    content = (
      <>
        <AlertTriangle className="w-5 h-5 text-amber-400" />
        <span>{t('chartLoadFailed')}</span>
        <span className="text-xs text-slate-500 max-w-md text-center">{errorMessage}</span>
      </>
    );
  } else if (isLoading) {
    content = <span>{t('chartLoading')}</span>;
  } else {
    content = <span>{t('chartNoData')}</span>;
  }
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0c1018] text-slate-400 text-sm pointer-events-none">
      {content}
    </div>
  );
};
