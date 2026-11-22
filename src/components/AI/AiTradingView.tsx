import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Activity, Bot, BrainCircuit, ChevronDown, ChevronUp, FlaskConical, Radar, Settings2, ShieldAlert } from 'lucide-react';
import { api } from '../../services/api';
import { useApp } from '../../context/AppContext';
import { useT } from '../../i18n';
import messages from '../../i18n/locales/ai';
import type { AiStatus, StrategyParams } from '../../types/stock';
import { AnalyzeTab } from './AnalyzeTab';
import { BacktestTab } from './BacktestTab';
import { ParamsEditor } from './ParamsEditor';
import { ScannerTab } from './ScannerTab';
import { TraderTab } from './TraderTab';

type Tab = 'trader' | 'scanner' | 'analyze' | 'backtest';
const TABS: Tab[] = ['trader', 'scanner', 'analyze', 'backtest'];

const PARAMS_KEY = 'stockstuck_ai_params';

export const AiTradingView: React.FC = () => {
  const { language } = useApp();
  const t = useT(messages);
  const [search, setSearch] = useSearchParams();
  const symbol = (search.get('symbol') || 'THYAO.IS').toUpperCase();
  const tabParam = search.get('tab') as Tab | null;
  const tab: Tab = tabParam && TABS.includes(tabParam) ? tabParam : search.get('symbol') ? 'analyze' : 'trader';

  const [status, setStatus] = useState<AiStatus | null>(null);
  const [params, setParams] = useState<StrategyParams | null>(() => {
    try {
      const saved = localStorage.getItem(PARAMS_KEY);
      return saved ? (JSON.parse(saved) as StrategyParams) : null;
    } catch {
      return null;
    }
  });
  const [draft, setDraft] = useState<StrategyParams | null>(params);
  const [showParams, setShowParams] = useState(false);

  useEffect(() => {
    const ctrl = new AbortController();
    api.ai
      .status(ctrl.signal)
      .then((s) => {
        setStatus(s);
        setParams((p) => p ?? s.defaults);
        setDraft((d) => d ?? s.defaults);
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, []);

  const go = (next: Partial<{ tab: Tab; symbol: string }>) => {
    const p = new URLSearchParams(search);
    if (next.tab) p.set('tab', next.tab);
    if (next.symbol) p.set('symbol', next.symbol);
    setSearch(p);
  };

  const applyParams = (p: StrategyParams) => {
    setParams(p);
    try {
      localStorage.setItem(PARAMS_KEY, JSON.stringify(p));
    } catch {
      // storage unavailable: keep in memory only
    }
  };

  const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: 'trader', label: t('tabTrader'), icon: <Activity className="w-4 h-4" /> },
    { id: 'scanner', label: t('tabScanner'), icon: <Radar className="w-4 h-4" /> },
    { id: 'analyze', label: t('tabAnalyze'), icon: <BrainCircuit className="w-4 h-4" /> },
    { id: 'backtest', label: t('tabBacktest'), icon: <FlaskConical className="w-4 h-4" /> },
  ];
  // The trader has its own parameter set; the shared panel drives scanner / analysis / backtest.
  const showsSharedParams = tab !== 'trader';

  return (
    <div className="w-full max-w-[1720px] mx-auto px-4 sm:px-6 py-6 flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white flex items-center gap-2">
            <Bot className="w-6 h-6 text-violet-400" /> {t('title')}
          </h1>
          <p className="text-sm text-slate-400 mt-1 max-w-3xl">{t('subtitle')}</p>
        </div>
        {status && (
          <div className="text-[11px] text-slate-500 text-right">
            {t('llmLabel')}:{' '}
            {status.llm.configured ? (
              <span className="text-emerald-300 font-bold">{status.llm.model}</span>
            ) : (
              <span className="text-slate-400">{t('llmOff')}</span>
            )}
          </div>
        )}
      </div>

      <div className="flex items-start gap-2.5 bg-amber-500/10 text-amber-200/90 rounded-xl px-4 py-3 text-xs leading-relaxed">
        <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
        <span>{t('disclaimer')}</span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 bg-[#141b27] p-1 rounded-xl">
          {tabs.map((item) => (
            <button
              key={item.id}
              onClick={() => go({ tab: item.id })}
              className={`flex items-center gap-1.5 px-3.5 h-9 rounded-lg text-xs font-bold transition ${tab === item.id ? 'bg-[#222c3f] text-white' : 'text-slate-400 hover:text-white'}`}
            >
              <span className={tab === item.id ? 'text-violet-400' : ''}>{item.icon}</span>
              {item.label}
            </button>
          ))}
        </div>
        {showsSharedParams && (
          <button
            onClick={() => setShowParams((v) => !v)}
            className="flex items-center gap-1.5 text-xs font-bold text-slate-300 hover:text-white"
          >
            <Settings2 className="w-4 h-4" /> {t('strategySettings')}
            {showParams ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>

      {showParams && showsSharedParams && draft && status && (
        <div className="bg-[#101520] rounded-2xl p-4 flex flex-col gap-3">
          <ParamsEditor value={draft} onChange={setDraft} language={language} onReset={() => setDraft(status.defaults)} />
          <button
            onClick={() => applyParams(draft)}
            className="self-end h-9 px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-black"
          >
            {t('apply')}
          </button>
        </div>
      )}

      {tab === 'trader' ? (
        <TraderTab />
      ) : !params ? null : tab === 'scanner' ? (
        <ScannerTab params={params} onOpen={(s) => go({ tab: 'analyze', symbol: s })} />
      ) : tab === 'analyze' ? (
        <AnalyzeTab symbol={symbol} onSymbolChange={(s) => go({ symbol: s })} params={params} status={status} />
      ) : (
        <BacktestTab symbol={symbol} onSymbolChange={(s) => go({ symbol: s })} params={params} />
      )}
    </div>
  );
};
