import React, { useEffect, useState } from 'react';
import { AlertTriangle, BrainCircuit, CheckCircle2, Loader2, MinusCircle, PlusCircle, Search, Sparkles, XCircle } from 'lucide-react';
import { api, isAbortError } from '../../services/api';
import { useApp } from '../../context/AppContext';
import { useT } from '../../i18n';
import messages from '../../i18n/locales/aiTabs';
import type { AiStatus, LlmAnalysis, SignalDetail, StrategyParams } from '../../types/stock';
import { displaySymbol, getAssetType } from '../../utils/assetUrl';
import { formatPercent, formatPrice } from '../../utils/format';
import { ActionBadge, ScoreBar } from './aiUi';

const ComponentBar: React.FC<{ label: string; value: number }> = ({ label, value }) => (
  <div className="flex items-center gap-3 text-xs">
    <span className="w-36 text-slate-400">{label}</span>
    <div className="flex-1">
      <ScoreBar score={Math.round(value * 100)} compact />
    </div>
  </div>
);

export const AnalyzeTab: React.FC<{
  symbol: string;
  onSymbolChange: (symbol: string) => void;
  params: StrategyParams;
  status: AiStatus | null;
}> = ({ symbol, onSymbolChange, params, status }) => {
  const { language } = useApp();
  const t = useT(messages);
  const [input, setInput] = useState(displaySymbol(symbol));
  const [data, setData] = useState<SignalDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [llm, setLlm] = useState<LlmAnalysis | null>(null);
  const [llmError, setLlmError] = useState<string | null>(null);
  const [llmLoading, setLlmLoading] = useState(false);

  useEffect(() => setInput(displaySymbol(symbol)), [symbol]);

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    setData(null);
    setLlm(null);
    setLlmError(null);
    api.ai
      .signal(symbol, { params, signal: ctrl.signal })
      .then(setData)
      .catch((err) => !isAbortError(err) && setError(err.message))
      .finally(() => !ctrl.signal.aborted && setLoading(false));
    return () => ctrl.abort();
  }, [symbol, params]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = input.trim().toUpperCase();
    if (!raw) return;
    // Bare 3-letter codes on this page mean TEFAS funds unless they are known US tickers.
    const sym = /^[A-Z0-9]{3}$/.test(raw) && getAssetType(raw) === 'fund' ? `${raw}.IS` : raw;
    onSymbolChange(sym);
  };

  const runLlm = async () => {
    setLlmLoading(true);
    setLlmError(null);
    try {
      const res = await api.ai.analyze(symbol, { language, params });
      setLlm(res.analysis);
    } catch (err) {
      setLlmError((err as Error).message);
    } finally {
      setLlmLoading(false);
    }
  };

  const s = data?.signal;
  const bt = data?.backtest;
  const isFund = data?.pricingType === 'DAILY_NAV';
  const cur = data?.currency;
  // The env var name is rendered as <code>, so the sentence is split around its placeholder.
  const [llmOffBefore, llmOffAfter] = t('llmOff').split('{envVar}');

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={submit} className="flex items-center gap-2 max-w-md">
        <div className="flex-1 flex items-center gap-2 bg-[#0c1018] rounded-xl px-3 h-10">
          <Search className="w-4 h-4 text-slate-500" />
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="THYAO.IS, AAPL, AFT, GRAM_ALTIN"
            className="bg-transparent flex-1 text-sm text-white font-mono"
          />
        </div>
        <button type="submit" className="h-10 px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-black">
          {t('analyze')}
        </button>
      </form>

      {loading && (
        <div className="flex items-center gap-2 text-sm text-slate-400 py-10 justify-center">
          <Loader2 className="w-5 h-5 animate-spin" /> {t('computing')}
        </div>
      )}
      {error && (
        <div className="flex items-center gap-2 text-sm text-amber-300 bg-amber-500/10 rounded-xl px-4 py-3">
          <AlertTriangle className="w-4 h-4" /> {error}
        </div>
      )}

      {data && s && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          {/* Signal */}
          <div className="xl:col-span-7 bg-[#101520] rounded-2xl p-5 flex flex-col gap-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="font-mono font-black text-2xl text-white">{displaySymbol(data.symbol)}</div>
                <div className="text-xs text-slate-400 max-w-md">{data.name}</div>
              </div>
              <div className="text-right">
                <div className="font-mono font-black text-xl text-white">{formatPrice(data.quote.price, cur, { isFund })}</div>
                <div
                  className={`text-xs font-mono font-bold ${(data.quote.changePercent ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}
                >
                  {formatPercent(data.quote.changePercent)}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <ActionBadge action={s.action} language={language} />
              <div className="flex-1 min-w-[200px]">
                <ScoreBar score={s.score} />
              </div>
              <div className="text-xs text-slate-400">
                {t('confidence')} <span className="font-mono font-black text-white">{s.confidence}/100</span>
              </div>
            </div>
            {s.previousScore !== null && (
              <p className="text-[11px] text-slate-500">
                {t('previousScore')}: <span className="font-mono">{s.previousScore}</span>
              </p>
            )}

            <div className="flex flex-col gap-2">
              <ComponentBar label={t('componentTrend')} value={s.components.trend} />
              <ComponentBar label={t('componentMomentum')} value={s.components.momentum} />
              <ComponentBar label={t('componentMeanReversion')} value={s.components.meanReversion} />
            </div>

            <div>
              <h4 className="text-[11px] font-black uppercase tracking-wide text-slate-500 mb-2">{t('reasons')}</h4>
              <ul className="flex flex-col gap-1.5">
                {s.reasons.map((r, i) => (
                  <li key={i} className="flex items-start gap-2 text-xs text-slate-300">
                    {r.impact === 'positive' ? (
                      <PlusCircle className="w-3.5 h-3.5 text-emerald-400 mt-0.5 shrink-0" />
                    ) : r.impact === 'negative' ? (
                      <MinusCircle className="w-3.5 h-3.5 text-rose-400 mt-0.5 shrink-0" />
                    ) : (
                      <span className="w-3.5 h-3.5 mt-0.5 shrink-0 rounded-full border border-slate-600" />
                    )}
                    {language === 'tr' ? r.tr : r.en}
                  </li>
                ))}
              </ul>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {[
                [t('exampleStop'), formatPrice(s.plan.stop, cur, { isFund }), 'text-rose-300'],
                [
                  t('takeProfit'),
                  s.plan.target !== null ? formatPrice(s.plan.target, cur, { isFund }) : t('trailingStop'),
                  'text-emerald-300',
                ],
                ['ATR %', s.atrPercent.toFixed(2), 'text-slate-200'],
                [t('exampleSize'), String(s.plan.exampleShares), 'text-slate-200'],
              ].map(([k, v, c]) => (
                <div key={k} className="bg-[#0c1018] rounded-xl p-2.5">
                  <div className="text-[10px] text-slate-500">{k}</div>
                  <div className={`font-mono font-black ${c}`}>{v}</div>
                </div>
              ))}
            </div>
            {isFund && <p className="text-[11px] text-amber-300/80">{t('fundNote')}</p>}
          </div>

          {/* Backtest summary + LLM */}
          <div className="xl:col-span-5 flex flex-col gap-4">
            <div className="bg-[#101520] rounded-2xl p-5">
              <h4 className="text-sm font-black text-white mb-1">{t('pastTestTitle')}</h4>
              <p className="text-[11px] text-slate-500 mb-3">{t('pastTestSubtitle')}</p>
              {bt ? (
                <div className="grid grid-cols-2 gap-2 text-xs">
                  {[
                    [t('strategyReturn'), formatPercent(bt.metrics.totalReturnPct, { decimals: 1 })],
                    [t('buyHoldReturn'), formatPercent(bt.metrics.buyHoldReturnPct, { decimals: 1 })],
                    [t('maxDrawdownShort'), formatPercent(bt.metrics.maxDrawdownPct, { decimals: 1 })],
                    [t('buyHoldMaxDrawdown'), formatPercent(bt.metrics.buyHoldMaxDrawdownPct, { decimals: 1 })],
                    ['Sharpe', bt.metrics.sharpe !== null ? bt.metrics.sharpe.toFixed(2) : '-'],
                    [
                      t('tradesWin'),
                      `${bt.metrics.tradeCount} / ${bt.metrics.winRatePct !== null ? bt.metrics.winRatePct.toFixed(0) + '%' : '-'}`,
                    ],
                  ].map(([k, v]) => (
                    <div key={k} className="bg-[#0c1018] rounded-xl p-2.5">
                      <div className="text-[10px] text-slate-500">{k}</div>
                      <div className="font-mono font-black text-slate-100">{v}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-500">{t('notEnoughData')}</p>
              )}
              {bt && bt.metrics.totalReturnPct < bt.metrics.buyHoldReturnPct && (
                <p className="text-[11px] text-amber-300/80 mt-3">{t('trailedBuyHold')}</p>
              )}
            </div>

            <div className="bg-[#101520] rounded-2xl p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BrainCircuit className="w-4 h-4 text-violet-400" />
                  <h4 className="text-sm font-black text-white">{t('llmTitle')}</h4>
                </div>
                {status?.llm.configured && (
                  <button
                    onClick={runLlm}
                    disabled={llmLoading}
                    className="h-8 px-3 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-[11px] font-black flex items-center gap-1.5"
                  >
                    {llmLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    {llm ? t('llmRefresh') : t('llmRequest')}
                  </button>
                )}
              </div>

              {status && !status.llm.configured && (
                <div className="text-xs text-slate-400 bg-[#0c1018] rounded-xl p-3 leading-relaxed">
                  {llmOffBefore}
                  <code className="text-violet-300">ANTHROPIC_API_KEY</code>
                  {llmOffAfter}
                </div>
              )}
              {status?.llm.configured && !llm && !llmLoading && !llmError && (
                <p className="text-xs text-slate-500">{t('llmIdle', { model: status.llm.model })}</p>
              )}
              {llmError && (
                <div className="flex items-start gap-2 text-xs text-amber-300">
                  <AlertTriangle className="w-4 h-4 shrink-0" /> {llmError}
                </div>
              )}
              {llm && (
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <ActionBadge action={llm.action} language={language} size="sm" />
                    <span className="px-2 py-0.5 rounded bg-white/[0.05] text-slate-300 font-bold">
                      {llm.stance === 'BULLISH' ? t('stanceBullish') : llm.stance === 'BEARISH' ? t('stanceBearish') : t('stanceNeutral')}
                    </span>
                    <span className="text-slate-400">
                      {t('confidence')} <b className="text-white font-mono">{llm.confidence}</b>
                    </span>
                    <span className="text-slate-400">
                      {t('horizon')}:{' '}
                      <b className="text-white">
                        {{ DAYS: t('horizonDays'), WEEKS: t('horizonWeeks'), MONTHS: t('horizonMonths') }[llm.timeHorizon]}
                      </b>
                    </span>
                    <span className={`flex items-center gap-1 ${llm.agreesWithQuant ? 'text-emerald-300' : 'text-amber-300'}`}>
                      {llm.agreesWithQuant ? <CheckCircle2 className="w-3.5 h-3.5" /> : <XCircle className="w-3.5 h-3.5" />}
                      {llm.agreesWithQuant ? t('agreesWithQuant') : t('disagreesWithQuant')}
                    </span>
                  </div>
                  <p className="text-sm text-slate-200 leading-relaxed">{llm.summary}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <div className="text-[10px] font-black uppercase text-emerald-400 mb-1">{t('drivers')}</div>
                      <ul className="list-disc pl-4 text-slate-300 flex flex-col gap-1">
                        {llm.drivers.map((d, i) => (
                          <li key={i}>{d}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <div className="text-[10px] font-black uppercase text-rose-400 mb-1">{t('risks')}</div>
                      <ul className="list-disc pl-4 text-slate-300 flex flex-col gap-1">
                        {llm.risks.map((d, i) => (
                          <li key={i}>{d}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                  <p className="text-[10px] text-slate-500">
                    {llm.model} · {t('dataQuality')}: {llm.dataQuality}
                    {llm.usage.inputTokens !== null && ` · ${llm.usage.inputTokens}+${llm.usage.outputTokens} token`}
                    {' · '}
                    {t('llmCaveat')}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
