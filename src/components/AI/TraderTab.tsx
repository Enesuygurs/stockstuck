import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Loader2,
  Pause,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  XCircle,
  Zap,
} from 'lucide-react';
import { api } from '../../services/api';
import { useApp } from '../../context/AppContext';
import { useT } from '../../i18n';
import messages from '../../i18n/locales/ai';
import common from '../../i18n/locales/common';
import type { TraderConfig, TraderCurrency, TraderLogEntry, TraderPosition, TraderState, TraderTimeframe } from '../../types/stock';
import { displaySymbol, getAssetType } from '../../utils/assetUrl';
import { formatDate, formatPercent, formatPrice } from '../../utils/format';
import { ActionBadge, ScoreBar } from './aiUi';
import { LineChart } from './LineChart';
import { ParamsEditor } from './ParamsEditor';

const LOG_STYLES: Record<TraderLogEntry['type'], string> = {
  BUY: 'bg-emerald-500/15 text-emerald-300',
  SELL: 'bg-rose-500/15 text-rose-300',
  VETO: 'bg-amber-500/15 text-amber-300',
  FILTER: 'bg-sky-500/10 text-sky-300',
  SKIP: 'bg-slate-500/15 text-slate-300',
  REVIEW: 'bg-violet-500/15 text-violet-300',
  STOP_MOVED: 'bg-cyan-500/10 text-cyan-300',
  ERROR: 'bg-rose-500/20 text-rose-200',
};

const CURRENCIES: TraderCurrency[] = ['TRY', 'USD'];

function heldText(ms: number) {
  const m = Math.max(0, Math.floor(ms / 60_000));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
}

const Kpi: React.FC<{ label: string; value: string; tone?: 'pos' | 'neg' | 'neutral' }> = ({ label, value, tone = 'neutral' }) => (
  <div className="bg-[#0c1018] rounded-xl px-3 py-2">
    <div className="text-[10px] uppercase font-bold tracking-wide text-slate-500">{label}</div>
    <div className={`font-mono font-black ${tone === 'pos' ? 'text-emerald-400' : tone === 'neg' ? 'text-rose-400' : 'text-slate-100'}`}>
      {value}
    </div>
  </div>
);

export const TraderTab: React.FC = () => {
  const { language, activeWatchlist } = useApp();
  const t = useT(messages);
  const tc = useT(common);
  const [state, setState] = useState<TraderState | null>(null);
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const clockOffset = useRef(0);

  // settings draft
  const [showSettings, setShowSettings] = useState(false);
  const [draft, setDraft] = useState<TraderConfig | null>(null);
  const [universeText, setUniverseText] = useState('');
  const [savedNote, setSavedNote] = useState(false);

  // evaluate now
  const [evalSymbol, setEvalSymbol] = useState('');
  const [evalResult, setEvalResult] = useState<string | null>(null);

  // Live stream (SSE). EventSource reconnects by itself; we only track the state.
  useEffect(() => {
    let closed = false;
    const unsubscribe = api.ai.trader.subscribe(
      (s) => {
        if (closed) return;
        clockOffset.current = s.serverTime - Date.now();
        setState(s);
        setConnected(true);
        setDraft((d) => d ?? s.config);
        setUniverseText((u) => u || s.config.universe.join(', '));
      },
      () => setConnected(false),
    );
    return () => {
      closed = true;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now() + clockOffset.current), 1000);
    return () => window.clearInterval(id);
  }, []);

  const act = async (fn: () => Promise<TraderState>, key: string) => {
    setBusy(key);
    setError(null);
    try {
      setState(await fn());
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const closePosition = (pos: TraderPosition) => {
    if (!window.confirm(t('confirmClose', { symbol: displaySymbol(pos.symbol) }))) return;
    act(() => api.ai.trader.closePosition(pos.id), `close-${pos.id}`);
  };

  const evaluate = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = evalSymbol.trim().toUpperCase();
    if (!raw) return;
    const symbol = /^[A-Z0-9]{3}$/.test(raw) && getAssetType(raw) === 'fund' ? `${raw}.IS` : raw;
    setBusy('evaluate');
    setEvalResult(null);
    setError(null);
    try {
      const { state: next, result } = await api.ai.trader.evaluate(symbol);
      setState(next);
      const key = `eval${result.action}` as Parameters<typeof t>[0];
      setEvalResult(
        t(key, {
          symbol: displaySymbol(result.symbol),
          score: result.score ?? '-',
          reason: result.reason ?? '',
          message: result.message ?? '',
        }),
      );
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const saveSettings = async () => {
    if (!draft) return;
    const universe = universeText
      .split(/[,\s]+/)
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    setBusy('save');
    setError(null);
    try {
      const next = await api.ai.trader.updateConfig({ ...draft, universe });
      setState(next);
      setDraft(next.config);
      setUniverseText(next.config.universe.join(', '));
      setSavedNote(true);
      window.setTimeout(() => setSavedNote(false), 2500);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const stats = useMemo(() => {
    const closed = (state?.trades || []).filter((tr) => tr.side === 'SELL');
    const wins = closed.filter((tr) => (tr.pnl ?? 0) > 0);
    const rs = closed.map((tr) => tr.rMultiple).filter((r): r is number => typeof r === 'number');
    const grossWin = wins.reduce((a, tr) => a + (tr.returnPct ?? 0), 0);
    const grossLoss = Math.abs(closed.filter((tr) => (tr.pnl ?? 0) <= 0).reduce((a, tr) => a + (tr.returnPct ?? 0), 0));
    const returns = closed.map((tr) => tr.returnPct ?? 0);
    return {
      count: closed.length,
      winRate: closed.length ? (wins.length / closed.length) * 100 : null,
      avgR: rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : null,
      profitFactor: grossLoss > 0 ? grossWin / grossLoss : null,
      best: returns.length ? Math.max(...returns) : null,
      worst: returns.length ? Math.min(...returns) : null,
    };
  }, [state?.trades]);

  if (!state || !draft) {
    return (
      <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-400">
        <Loader2 className="w-5 h-5 animate-spin" /> {t('loadingState')}
      </div>
    );
  }

  const posValue = (cur: TraderCurrency) =>
    state.positions.filter((p) => p.currency === cur).reduce((a, p) => a + p.shares * p.lastPrice, 0);
  const nextIn = state.enabled && state.nextRunAt ? Math.max(0, Math.round((state.nextRunAt - now) / 1000)) : null;
  const signals = Object.entries(state.lastSignals).sort((a, b) => (b[1].score ?? -999) - (a[1].score ?? -999));
  const llmOk = state.llm.configured;

  return (
    <div className="flex flex-col gap-4">
      <div className="bg-amber-500/10 text-amber-200/90 text-xs rounded-xl px-4 py-3 leading-relaxed">{t('demoBanner')}</div>

      {/* Status & controls */}
      <div className="bg-[#101520] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
          <span
            className={`px-2.5 py-1 rounded-lg font-black ${state.enabled ? 'bg-emerald-500/15 text-emerald-300' : 'bg-slate-500/15 text-slate-300'}`}
          >
            {state.enabled ? t('statusRunning') : t('statusStopped')}
          </span>
          <span className={`flex items-center gap-1.5 font-bold ${connected ? 'text-emerald-300' : 'text-amber-300'}`}>
            <Radio className={`w-3.5 h-3.5 ${connected ? 'animate-pulse' : ''}`} />
            {connected ? t('live') : t('reconnecting')}
          </span>
          {state.running && (
            <span className="flex items-center gap-1 text-violet-300">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> {t('scanning')}
            </span>
          )}
          <span className="text-slate-400">
            {t('lastTick')}: <b className="text-slate-200">{formatDate(state.lastRunAt, language, true)}</b>
          </span>
          {nextIn !== null && !state.running && (
            <span className="text-slate-400">
              {t('nextTick')}: <b className="text-slate-200 font-mono">{t('inSeconds', { s: nextIn })}</b>
            </span>
          )}
          {state.lastError && (
            <span className="text-rose-300">
              {t('lastError')}: {state.lastError}
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {state.enabled ? (
            <button
              onClick={() => act(() => api.ai.trader.action('stop'), 'stop')}
              disabled={!!busy}
              className="h-9 px-3 rounded-xl bg-slate-700 hover:bg-slate-600 text-white text-xs font-black flex items-center gap-1.5 disabled:opacity-50"
            >
              <Pause className="w-4 h-4" /> {t('stop')}
            </button>
          ) : (
            <button
              onClick={() => act(() => api.ai.trader.action('start'), 'start')}
              disabled={!!busy}
              className="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-1.5 disabled:opacity-50"
            >
              <Play className="w-4 h-4" /> {t('start')}
            </button>
          )}
          <button
            onClick={() => act(() => api.ai.trader.action('run'), 'run')}
            disabled={!!busy || state.running}
            className="h-9 px-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-black flex items-center gap-1.5 disabled:opacity-50"
          >
            {busy === 'run' ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />} {t('scanNow')}
          </button>
          <button
            onClick={() => window.confirm(t('confirmCloseAll')) && act(() => api.ai.trader.action('close-all'), 'close-all')}
            disabled={!!busy || state.positions.length === 0}
            className="h-9 px-3 rounded-xl bg-rose-600/80 hover:bg-rose-500 text-white text-xs font-black flex items-center gap-1.5 disabled:opacity-40"
          >
            <XCircle className="w-4 h-4" /> {t('closeAll')}
          </button>
          <button
            onClick={() => window.confirm(t('confirmReset')) && act(() => api.ai.trader.action('reset'), 'reset')}
            disabled={!!busy}
            className="h-9 px-3 rounded-xl bg-[#182030] hover:bg-[#222d42] text-slate-300 text-xs font-black flex items-center gap-1.5 disabled:opacity-50"
          >
            <RotateCcw className="w-4 h-4" /> {t('reset')}
          </button>
        </div>
      </div>
      {error && (
        <div className="flex items-center gap-2 text-xs text-rose-300">
          <AlertTriangle className="w-4 h-4" /> {error}
        </div>
      )}

      {/* Accounts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {CURRENCIES.map((cur) => {
          const acct = state.accounts[cur];
          const invested = posValue(cur);
          const equity = acct.cash + invested;
          const start = state.config.startingCash[cur];
          const today = equity - acct.dayStartEquity;
          const total = equity - start;
          const limit = state.config.risk.dailyLossLimitPct;
          const limitHit = limit > 0 && equity <= acct.dayStartEquity * (1 - limit / 100);
          return (
            <div key={cur} className="bg-[#101520] rounded-2xl p-4 flex flex-col gap-3">
              <div className="flex items-end justify-between">
                <div>
                  <div className="text-[10px] uppercase font-black text-slate-500">{t('account', { cur })}</div>
                  <div className="font-mono font-black text-2xl text-white">{formatPrice(equity, cur, { decimals: 2 })}</div>
                </div>
                <div className={`font-mono font-black text-lg ${total >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {formatPercent(start > 0 ? (total / start) * 100 : 0)}
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <Kpi label={t('cash')} value={formatPrice(acct.cash, cur, { decimals: 2 })} />
                <Kpi label={t('invested')} value={formatPrice(invested, cur, { decimals: 2 })} />
                <Kpi
                  label={t('todayPnl')}
                  value={formatPrice(today, cur, { decimals: 2, signed: true })}
                  tone={today > 0 ? 'pos' : today < 0 ? 'neg' : 'neutral'}
                />
                <Kpi
                  label={t('totalPnl')}
                  value={formatPrice(total, cur, { decimals: 2, signed: true })}
                  tone={total > 0 ? 'pos' : total < 0 ? 'neg' : 'neutral'}
                />
              </div>
              {limitHit && <div className="text-[11px] font-bold text-amber-300">{t('dailyLimitHit')}</div>}
              <LineChart
                height={130}
                series={[{ name: cur, color: '#a78bfa', points: state.equityHistory.map((p) => ({ x: p.time, y: p[cur] })) }]}
                formatY={(v) => Math.round(v).toLocaleString(language === 'tr' ? 'tr-TR' : 'en-US')}
                formatX={(x) => formatDate(x, language, true)}
                emptyText={t('chartNeedsTicks')}
              />
            </div>
          );
        })}
      </div>

      {/* Performance */}
      <div className="bg-[#101520] rounded-2xl p-4">
        <h4 className="text-sm font-black text-white mb-2">{t('statsTitle')}</h4>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          <Kpi label={t('closedTrades')} value={String(stats.count)} />
          <Kpi label={t('winRate')} value={stats.winRate !== null ? `${stats.winRate.toFixed(0)}%` : '-'} />
          <Kpi
            label={t('avgR')}
            value={stats.avgR !== null ? stats.avgR.toFixed(2) : '-'}
            tone={stats.avgR === null ? 'neutral' : stats.avgR >= 0 ? 'pos' : 'neg'}
          />
          <Kpi label={t('profitFactor')} value={stats.profitFactor !== null ? stats.profitFactor.toFixed(2) : '-'} />
          <Kpi label={t('bestTrade')} value={formatPercent(stats.best)} tone="pos" />
          <Kpi label={t('worstTrade')} value={formatPercent(stats.worst)} tone="neg" />
        </div>
      </div>

      {/* Open positions */}
      <div className="bg-[#101520] rounded-2xl p-4 overflow-x-auto">
        <h4 className="text-sm font-black text-white mb-2">
          {t('openPositions')} ({state.positions.length}/{state.config.maxOpenPositions})
        </h4>
        <table className="w-full text-xs">
          <thead>
            <tr className="text-[10px] uppercase text-slate-500 text-left">
              <th className="py-1.5">{t('colAsset')}</th>
              <th className="py-1.5 text-right">{t('colQty')}</th>
              <th className="py-1.5 text-right">{t('colEntry')}</th>
              <th className="py-1.5 text-right">{t('colLast')}</th>
              <th className="py-1.5 text-right">{t('colPnl')}</th>
              <th className="py-1.5 text-right">{t('colR')}</th>
              <th className="py-1.5 text-right">{t('colStop')}</th>
              <th className="py-1.5 text-right">{t('colTarget')}</th>
              <th className="py-1.5 text-right">{t('colHeld')}</th>
              <th className="py-1.5 text-right">{t('colScore')}</th>
              <th className="py-1.5">{t('colAi')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {state.positions.map((p) => {
              const value = p.shares * p.lastPrice;
              const pnl = value - p.cost;
              const pnlPct = (pnl / p.cost) * 100;
              const r = p.entryPrice - p.initialStop;
              const rMult = r > 0 ? (p.lastPrice - p.entryPrice) / r : null;
              return (
                <tr key={p.id} className="border-t border-white/[0.04]">
                  <td className="py-2">
                    <div className="font-mono font-black text-white">{displaySymbol(p.symbol)}</div>
                    <div className="text-[10px] text-slate-500 truncate max-w-[140px]">
                      {p.timeframe} · {p.name}
                    </div>
                  </td>
                  <td className="py-2 text-right font-mono text-slate-300">{p.shares}</td>
                  <td className="py-2 text-right font-mono text-slate-300">{formatPrice(p.entryPrice, p.currency)}</td>
                  <td className="py-2 text-right font-mono text-white">{formatPrice(p.lastPrice, p.currency)}</td>
                  <td className={`py-2 text-right font-mono font-bold ${pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                    {formatPrice(pnl, p.currency, { decimals: 2, signed: true })}
                    <div className="text-[10px]">{formatPercent(pnlPct)}</div>
                  </td>
                  <td
                    className={`py-2 text-right font-mono ${rMult === null ? 'text-slate-500' : rMult >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}
                  >
                    {rMult !== null ? `${rMult >= 0 ? '+' : ''}${rMult.toFixed(2)}R` : '-'}
                  </td>
                  <td className="py-2 text-right font-mono text-rose-300">
                    {formatPrice(p.stop, p.currency)}
                    {p.breakEven && (
                      <span title={t('breakEvenTitle')} className="ml-1 px-1 rounded bg-cyan-500/15 text-cyan-300 text-[9px] font-black">
                        {t('breakEven')}
                      </span>
                    )}
                  </td>
                  <td className="py-2 text-right font-mono text-slate-300">
                    {p.target !== null ? formatPrice(p.target, p.currency) : <span className="text-slate-500">{t('noTarget')}</span>}
                  </td>
                  <td className="py-2 text-right font-mono text-slate-400">{heldText(now - p.entryTime)}</td>
                  <td className="py-2 text-right font-mono text-slate-300">{p.entryScore}</td>
                  <td className="py-2 text-slate-400 max-w-[160px] truncate" title={p.review?.rationale || p.llm?.rationale}>
                    {p.review
                      ? `${p.review.action} ${p.review.confidence}`
                      : p.llm
                        ? `${p.llm.approve ? '✓' : '✗'} ${p.llm.confidence}`
                        : '-'}
                  </td>
                  <td className="py-2 text-right">
                    <button
                      onClick={() => closePosition(p)}
                      disabled={!!busy}
                      className="px-2.5 py-1 rounded-lg bg-rose-600/80 hover:bg-rose-500 text-white text-[11px] font-black disabled:opacity-50"
                    >
                      {t('closeNow')}
                    </button>
                  </td>
                </tr>
              );
            })}
            {state.positions.length === 0 && (
              <tr>
                <td colSpan={12} className="py-6 text-center text-slate-500">
                  {t('noPositions')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Evaluate now + market watch */}
        <div className="bg-[#101520] rounded-2xl p-4 flex flex-col gap-3">
          <div>
            <h4 className="text-sm font-black text-white flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-amber-300" /> {t('evaluateTitle')}
            </h4>
            <p className="text-[11px] text-slate-500 mt-0.5">{t('evaluateHint')}</p>
          </div>
          <form onSubmit={evaluate} className="flex items-center gap-2">
            <div className="flex-1 flex items-center gap-2 bg-[#0c1018] rounded-xl px-3 h-9">
              <Search className="w-4 h-4 text-slate-500" />
              <input
                value={evalSymbol}
                onChange={(e) => setEvalSymbol(e.target.value)}
                placeholder="BTC-USD, THYAO.IS, AAPL"
                className="bg-transparent flex-1 text-sm text-white font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={!!busy}
              className="h-9 px-3 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-black disabled:opacity-50 flex items-center gap-1.5"
            >
              {busy === 'evaluate' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />} {t('evaluate')}
            </button>
          </form>
          {evalResult && <div className="text-xs text-slate-200 bg-[#0c1018] rounded-xl px-3 py-2">{evalResult}</div>}

          <h4 className="text-sm font-black text-white mt-2">{t('watchTitle')}</h4>
          <div className="overflow-x-auto max-h-[360px] overflow-y-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-[10px] uppercase text-slate-500 text-left">
                  <th className="py-1.5">{t('colAsset')}</th>
                  <th className="py-1.5">{t('watchSignal')}</th>
                  <th className="py-1.5 min-w-[120px]">{t('watchScore')}</th>
                  <th className="py-1.5">{t('watchMarket')}</th>
                  <th className="py-1.5 text-right">{t('watchUpdated')}</th>
                </tr>
              </thead>
              <tbody>
                {signals.map(([symbol, s]) => (
                  <tr
                    key={symbol}
                    className="border-t border-white/[0.04]"
                    title={s.reasons?.map((r) => (language === 'tr' ? r.tr : r.en)).join(' · ')}
                  >
                    <td className="py-1.5 font-mono font-black text-white">{displaySymbol(symbol)}</td>
                    <td className="py-1.5">
                      {s.action ? (
                        <ActionBadge action={s.action} language={language} size="sm" />
                      ) : (
                        <span className="text-rose-300 text-[10px]">{s.error}</span>
                      )}
                    </td>
                    <td className="py-1.5">{typeof s.score === 'number' ? <ScoreBar score={s.score} compact /> : '-'}</td>
                    <td className={`py-1.5 text-[11px] font-bold ${s.marketOpen ? 'text-emerald-300' : 'text-slate-500'}`}>
                      {s.marketOpen === undefined ? '-' : s.marketOpen ? t('marketOpen') : t('marketClosed')}
                    </td>
                    <td className="py-1.5 text-right font-mono text-slate-500">{formatDate(s.updatedAt, language, true)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Decision log */}
        <div className="bg-[#101520] rounded-2xl p-4 max-h-[560px] overflow-y-auto">
          <h4 className="text-sm font-black text-white mb-2">{t('logTitle')}</h4>
          {state.log.length === 0 && <p className="text-xs text-slate-500">{t('noLog')}</p>}
          <ul className="flex flex-col gap-1.5 text-xs">
            {state.log.map((l, i) => (
              <li key={`${l.time}-${i}`} className="flex items-start gap-2">
                <span className="text-slate-500 font-mono whitespace-nowrap">{formatDate(l.time, language, true)}</span>
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-black whitespace-nowrap ${LOG_STYLES[l.type] || ''}`}>
                  {t(`log${l.type}` as Parameters<typeof t>[0])}
                </span>
                <span className="text-slate-300">
                  {l.symbol && <b className="font-mono text-white mr-1">{displaySymbol(l.symbol)}</b>}
                  {l.reason && <span className="mr-1">{t(`reason${l.reason}` as Parameters<typeof t>[0])}</span>}
                  {typeof l.pnl === 'number' && (
                    <span className={l.pnl >= 0 ? 'text-emerald-300' : 'text-rose-300'}>
                      {l.pnl >= 0 ? '+' : ''}
                      {l.pnl.toFixed(2)}{' '}
                    </span>
                  )}
                  {(language === 'tr' ? l.message : (l.messageEn ?? l.message)) ?? ''}
                  {typeof l.score === 'number' && <span className="text-slate-500"> · {t('scoreShort', { score: l.score })}</span>}
                  {l.reasons && l.reasons.length > 0 && (
                    <span className="text-slate-500"> · {l.reasons.map((r) => (language === 'tr' ? r.tr : r.en)).join(' · ')}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Trade history */}
      <div className="bg-[#101520] rounded-2xl p-4 overflow-x-auto max-h-[420px] overflow-y-auto">
        <h4 className="text-sm font-black text-white mb-2">{t('tradesTitle')}</h4>
        <table className="w-full text-xs">
          <tbody>
            {state.trades.map((tr) => (
              <tr key={tr.id} className="border-t border-white/[0.04]">
                <td className="py-1.5 text-slate-400 font-mono whitespace-nowrap">{formatDate(tr.time, language, true)}</td>
                <td className={`py-1.5 font-black ${tr.side === 'BUY' ? 'text-emerald-300' : 'text-rose-300'}`}>
                  {tr.side === 'BUY' ? t('logBUY') : t('logSELL')}
                </td>
                <td className="py-1.5 font-mono text-white">{displaySymbol(tr.symbol)}</td>
                <td className="py-1.5 text-right font-mono text-slate-300">
                  {tr.shares} × {formatPrice(tr.price, tr.currency)}
                </td>
                <td className="py-1.5 text-slate-400">{t(`reason${tr.reason}` as Parameters<typeof t>[0])}</td>
                <td
                  className={`py-1.5 text-right font-mono ${tr.pnl === undefined ? 'text-slate-500' : tr.pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}
                >
                  {tr.pnl !== undefined
                    ? `${formatPrice(tr.pnl, tr.currency, { decimals: 2, signed: true })} (${formatPercent(tr.returnPct)})`
                    : ''}
                </td>
                <td className="py-1.5 text-right font-mono text-slate-500">
                  {typeof tr.rMultiple === 'number' ? `${tr.rMultiple >= 0 ? '+' : ''}${tr.rMultiple.toFixed(2)}R` : ''}
                </td>
              </tr>
            ))}
            {state.trades.length === 0 && (
              <tr>
                <td className="py-6 text-center text-slate-500">{t('noTrades')}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Settings */}
      <div className="bg-[#101520] rounded-2xl p-4 flex flex-col gap-4">
        <button onClick={() => setShowSettings((v) => !v)} className="flex items-center justify-between text-left">
          <h4 className="text-sm font-black text-white">{t('settingsTitle')}</h4>
          {showSettings ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
        </button>
        {showSettings && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 text-xs">
              <label className="bg-[#0c1018] rounded-xl px-3 py-2 flex flex-col gap-1">
                <span className="text-[10px] font-bold uppercase text-slate-500">{t('timeframe')}</span>
                <select
                  value={draft.timeframe}
                  onChange={(e) => setDraft({ ...draft, timeframe: e.target.value as TraderTimeframe })}
                  className="bg-transparent text-white font-bold"
                >
                  {(['5m', '15m', '1h', '1d'] as const).map((tf) => (
                    <option key={tf} value={tf} className="bg-[#0c1018]">
                      {t(`tf${tf}` as Parameters<typeof t>[0])}
                    </option>
                  ))}
                </select>
              </label>
              {(
                [
                  ['interval', draft.intervalSeconds, (v: number) => setDraft({ ...draft, intervalSeconds: v })],
                  ['maxPositions', draft.maxOpenPositions, (v: number) => setDraft({ ...draft, maxOpenPositions: v })],
                  ['cooldown', draft.cooldownMinutes, (v: number) => setDraft({ ...draft, cooldownMinutes: v })],
                  [
                    'dailyLoss',
                    draft.risk.dailyLossLimitPct,
                    (v: number) => setDraft({ ...draft, risk: { ...draft.risk, dailyLossLimitPct: v } }),
                  ],
                  ['maxHold', draft.risk.maxHoldMinutes, (v: number) => setDraft({ ...draft, risk: { ...draft.risk, maxHoldMinutes: v } })],
                  ['breakEvenAt', draft.risk.breakEvenAtR, (v: number) => setDraft({ ...draft, risk: { ...draft.risk, breakEvenAtR: v } })],
                  [
                    'minDailyScore',
                    draft.trendFilter.minDailyScore,
                    (v: number) => setDraft({ ...draft, trendFilter: { ...draft.trendFilter, minDailyScore: v } }),
                  ],
                ] as const
              ).map(([key, value, onChange]) => (
                <label key={key} className="bg-[#0c1018] rounded-xl px-3 py-2 flex flex-col gap-1">
                  <span className="text-[10px] font-bold uppercase text-slate-500">{t(key)}</span>
                  <input
                    type="number"
                    value={value}
                    onChange={(e) => onChange(Number(e.target.value))}
                    className="bg-transparent text-white font-mono font-black"
                  />
                </label>
              ))}
              {CURRENCIES.map((cur) => (
                <label key={cur} className="bg-[#0c1018] rounded-xl px-3 py-2 flex flex-col gap-1">
                  <span className="text-[10px] font-bold uppercase text-slate-500">{t('startingCash', { cur })}</span>
                  <input
                    type="number"
                    value={draft.startingCash[cur]}
                    onChange={(e) => setDraft({ ...draft, startingCash: { ...draft.startingCash, [cur]: Number(e.target.value) } })}
                    className="bg-transparent text-white font-mono font-black"
                  />
                </label>
              ))}
            </div>

            <label className="flex flex-col gap-1 text-xs">
              <span className="flex items-center justify-between text-slate-400 font-bold">
                {t('universe')}
                <button
                  type="button"
                  onClick={() => setUniverseText(activeWatchlist.symbols.join(', '))}
                  className="text-violet-300 hover:text-violet-200"
                >
                  {t('useWatchlist')}
                </button>
              </span>
              <textarea
                value={universeText}
                onChange={(e) => setUniverseText(e.target.value)}
                rows={2}
                className="bg-[#0c1018] rounded-xl p-3 font-mono text-white"
              />
            </label>

            <div className="flex flex-col gap-2 text-xs text-slate-300">
              <label className="flex items-center gap-2" title={t('trendFilterHint')}>
                <input
                  type="checkbox"
                  checked={draft.trendFilter.enabled}
                  onChange={(e) => setDraft({ ...draft, trendFilter: { ...draft.trendFilter, enabled: e.target.checked } })}
                />
                {t('trendFilter')} <span className="text-slate-500">— {t('trendFilterHint')}</span>
              </label>
              <label className={`flex items-center gap-2 ${llmOk ? '' : 'text-slate-500'}`}>
                <input
                  type="checkbox"
                  disabled={!llmOk}
                  checked={draft.llm.confirmEntries}
                  onChange={(e) => setDraft({ ...draft, llm: { ...draft.llm, confirmEntries: e.target.checked } })}
                />
                {t('llmConfirm')} {!llmOk && <span>({t('llmNeedsKey')})</span>}
              </label>
              <label className={`flex items-center gap-2 ${llmOk ? '' : 'text-slate-500'}`}>
                <input
                  type="checkbox"
                  disabled={!llmOk}
                  checked={draft.llm.reviewPositions}
                  onChange={(e) => setDraft({ ...draft, llm: { ...draft.llm, reviewPositions: e.target.checked } })}
                />
                {t('llmReview')}
                <input
                  type="number"
                  disabled={!llmOk}
                  value={draft.llm.reviewEveryMinutes}
                  onChange={(e) => setDraft({ ...draft, llm: { ...draft.llm, reviewEveryMinutes: Number(e.target.value) } })}
                  className="w-16 bg-[#0c1018] rounded px-2 py-0.5 font-mono text-white"
                  title={t('llmEvery')}
                />
                <span className="text-slate-500">{t('llmEvery')}</span>
              </label>
            </div>

            <div>
              <h5 className="text-[11px] font-black uppercase text-slate-500 mb-2">{t('strategyParams')}</h5>
              <ParamsEditor value={draft.params} onChange={(params) => setDraft({ ...draft, params })} language={language} />
            </div>
            <p className="text-[11px] text-slate-500">{t('defaultsNote')}</p>

            <div className="flex items-center justify-end gap-3">
              {savedNote && <span className="text-xs text-emerald-300">{t('settingsSaved')}</span>}
              <button
                onClick={saveSettings}
                disabled={busy === 'save'}
                className="h-9 px-4 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-black flex items-center gap-1.5 disabled:opacity-50"
              >
                {busy === 'save' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} {tc('save')}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
