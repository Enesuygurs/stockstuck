import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, ArrowRight, AlertTriangle } from 'lucide-react';
import { api, isAbortError } from '../../services/api';
import { useApp } from '../../context/AppContext';
import { useT } from '../../i18n';
import messages from '../../i18n/locales/aiTabs';
import type { AssetType, SignalDetail } from '../../types/stock';
import { formatPercent, formatPrice } from '../../utils/format';
import { ActionBadge, ScoreBar } from './aiUi';

interface Props {
  /** API symbol (e.g. THYAO.IS, AFT.IS, AAPL) */
  symbol: string;
  type?: AssetType;
}

/** Compact quant-signal summary for the asset page, linking to the full AI Trading page. */
export const AiSignalCard: React.FC<Props> = ({ symbol, type }) => {
  const { language } = useApp();
  const t = useT(messages);
  const [data, setData] = useState<SignalDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    setData(null);
    setError(null);
    api.ai
      .signal(symbol, { type, signal: ctrl.signal })
      .then(setData)
      .catch((err) => {
        if (!isAbortError(err)) setError(err.message);
      });
    return () => ctrl.abort();
  }, [symbol, type]);

  const s = data?.signal;
  const bt = data?.backtest?.metrics;
  const isFund = data?.pricingType === 'DAILY_NAV';

  return (
    <div className="bg-[#101520] rounded-2xl p-5 shadow-lg flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Bot className="w-4 h-4 text-violet-400" />
          <h3 className="text-sm font-black text-white">{t('cardTitle')}</h3>
        </div>
        <Link
          to={`/ai?symbol=${encodeURIComponent(symbol)}`}
          className="text-[11px] font-bold text-violet-300 hover:text-violet-200 flex items-center gap-1"
        >
          {t('cardMore')} <ArrowRight className="w-3 h-3" />
        </Link>
      </div>

      {error && (
        <div className="flex items-start gap-2 text-xs text-slate-400">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {!error && !s && <div className="h-16 rounded-xl bg-white/[0.03] animate-pulse" />}

      {s && data && (
        <>
          <div className="flex items-center justify-between gap-3">
            <ActionBadge action={s.action} language={language} />
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-wide text-slate-500 font-bold">{t('confidence')}</div>
              <div className="font-mono font-black text-white">{s.confidence}/100</div>
            </div>
          </div>
          <ScoreBar score={s.score} />
          <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
            <div className="bg-[#0c1018] rounded-lg p-2">
              <div className="text-slate-500 font-sans">{t('exampleStop')}</div>
              <div className="text-rose-300 font-bold">{formatPrice(s.plan.stop, data.currency, { isFund })}</div>
            </div>
            <div className="bg-[#0c1018] rounded-lg p-2">
              <div className="text-slate-500 font-sans">{t('backtestVsHold')}</div>
              <div className="text-slate-200 font-bold">
                {bt ? `${formatPercent(bt.totalReturnPct, { decimals: 1 })} / ${formatPercent(bt.buyHoldReturnPct, { decimals: 1 })}` : '-'}
              </div>
            </div>
          </div>
          <p className="text-[10px] leading-relaxed text-slate-500">{t('ruleBasedNote')}</p>
        </>
      )}
    </div>
  );
};
