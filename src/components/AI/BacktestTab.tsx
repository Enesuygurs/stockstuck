import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, FlaskConical, Loader2 } from 'lucide-react';
import { api, isAbortError } from '../../services/api';
import { useApp } from '../../context/AppContext';
import { useT } from '../../i18n';
import messages from '../../i18n/locales/aiTabs';
import type { BacktestResult, StrategyParams } from '../../types/stock';
import { displaySymbol, getAssetType } from '../../utils/assetUrl';
import { formatDate, formatPercent, formatPrice } from '../../utils/format';
import { LineChart } from './LineChart';

type Range = '1y' | '2y' | '5y' | '10y';

export const BacktestTab: React.FC<{ symbol: string; onSymbolChange: (s: string) => void; params: StrategyParams }> = ({
  symbol,
  onSymbolChange,
  params,
}) => {
  const { language } = useApp();
  const t = useT(messages);
  const [input, setInput] = useState(displaySymbol(symbol));
  const [range, setRange] = useState<Range>('5y');
  const [sizing, setSizing] = useState<'full' | 'risk'>('full');
  const [result, setResult] = useState<BacktestResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const ctrlRef = useRef<AbortController | null>(null);

  useEffect(() => setInput(displaySymbol(symbol)), [symbol]);

  const run = async (sym = symbol) => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setLoading(true);
    setError(null);
    try {
      setResult(await api.ai.backtest({ symbol: sym, range, sizing, params }, ctrl.signal));
    } catch (err) {
      if (!isAbortError(err)) {
        setError((err as Error).message);
        setResult(null);
      }
    } finally {
      if (ctrlRef.current === ctrl) setLoading(false);
    }
  };

  useEffect(() => {
    run(symbol);
    return () => ctrlRef.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbol, range, sizing, params]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = input.trim().toUpperCase();
    if (!raw) return;
    const sym = /^[A-Z0-9]{3}$/.test(raw) && getAssetType(raw) === 'fund' ? `${raw}.IS` : raw;
    if (sym === symbol) run(sym);
    else onSymbolChange(sym);
  };

  const m = result?.metrics;
  const cur = result?.currency;
  const isFund = result?.pricingType === 'DAILY_NAV';
  const metricRows: [string, string, string][] = m
    ? [
        [t('totalReturn'), formatPercent(m.totalReturnPct, { decimals: 1 }), formatPercent(m.buyHoldReturnPct, { decimals: 1 })],
        [t('cagr'), formatPercent(m.cagrPct, { decimals: 1 }), '-'],
        [t('maxDrawdown'), formatPercent(m.maxDrawdownPct, { decimals: 1 }), formatPercent(m.buyHoldMaxDrawdownPct, { decimals: 1 })],
        ['Sharpe', m.sharpe !== null ? m.sharpe.toFixed(2) : '-', '-'],
        ['Sortino', m.sortino !== null ? m.sortino.toFixed(2) : '-', '-'],
        [t('tradeCount'), String(m.tradeCount), '1'],
        [t('winRate'), m.winRatePct !== null ? `${m.winRatePct.toFixed(0)}%` : '-', '-'],
        [t('profitFactor'), m.profitFactor !== null ? m.profitFactor.toFixed(2) : '-', '-'],
        [t('avgTrade'), formatPercent(m.avgTradePct), '-'],
        [t('timeInMarket'), `${m.exposurePct.toFixed(0)}%`, '100%'],
      ]
    : [];

  return (
    <div className="flex flex-col gap-4">
      <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          className="h-10 w-48 bg-[#0c1018] rounded-xl px-3 text-sm text-white font-mono"
          placeholder="THYAO.IS"
        />
        <div className="flex items-center gap-1 bg-[#0c1018] p-1 rounded-xl text-xs font-bold">
          {(['1y', '2y', '5y', '10y'] as Range[]).map((r) => (
            <button
              type="button"
              key={r}
              onClick={() => setRange(r)}
              className={`px-2.5 py-1.5 rounded-lg ${range === r ? 'bg-[#222c3f] text-white' : 'text-slate-400'}`}
            >
              {r.replace('y', t('rangeYearSuffix'))}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 bg-[#0c1018] p-1 rounded-xl text-xs font-bold">
          <button
            type="button"
            onClick={() => setSizing('full')}
            className={`px-2.5 py-1.5 rounded-lg ${sizing === 'full' ? 'bg-[#222c3f] text-white' : 'text-slate-400'}`}
          >
            {t('sizingFull')}
          </button>
          <button
            type="button"
            onClick={() => setSizing('risk')}
            className={`px-2.5 py-1.5 rounded-lg ${sizing === 'risk' ? 'bg-[#222c3f] text-white' : 'text-slate-400'}`}
          >
            {t('sizingRisk')}
          </button>
        </div>
        <button
          type="submit"
          disabled={loading}
          className="h-10 px-4 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-black flex items-center gap-2"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FlaskConical className="w-4 h-4" />}
          {t('runBacktest')}
        </button>
      </form>

      {error && (
        <div className="flex items-center gap-2 text-sm text-amber-300 bg-amber-500/10 rounded-xl px-4 py-3">
          <AlertTriangle className="w-4 h-4" /> {error}
        </div>
      )}

      {result && m && (
        <>
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-8 bg-[#101520] rounded-2xl p-4">
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-sm font-black text-white">
                  {displaySymbol(result.symbol)} · {formatDate(result.period.from * 1000, language)} –{' '}
                  {formatDate(result.period.to * 1000, language)}
                </h4>
                <span className="text-[11px] text-slate-500">{t('startCapital')}</span>
              </div>
              <LineChart
                series={[
                  { name: t('strategy'), color: '#a78bfa', points: result.equityCurve.map((p) => ({ x: p.time, y: p.equity })) },
                  {
                    name: t('buyHold'),
                    color: '#64748b',
                    dashed: true,
                    points: result.equityCurve.map((p) => ({ x: p.time, y: p.benchmark })),
                  },
                ]}
                formatY={(v) => Math.round(v).toLocaleString(language === 'tr' ? 'tr-TR' : 'en-US')}
                formatX={(x) => formatDate(x * 1000, language)}
              />
            </div>
            <div className="xl:col-span-4 bg-[#101520] rounded-2xl p-4">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-[10px] uppercase text-slate-500">
                    <th className="text-left py-1.5" />
                    <th className="text-right py-1.5">{t('strategy')}</th>
                    <th className="text-right py-1.5">{t('buyHoldShort')}</th>
                  </tr>
                </thead>
                <tbody>
                  {metricRows.map(([k, a, b]) => (
                    <tr key={k} className="border-t border-white/[0.04]">
                      <td className="py-1.5 text-slate-400">{k}</td>
                      <td className="py-1.5 text-right font-mono font-bold text-white">{a}</td>
                      <td className="py-1.5 text-right font-mono text-slate-400">{b}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="text-[10px] text-slate-500 mt-3 leading-relaxed">{t('backtestNote', { cost: m.costPerSidePct.toFixed(2) })}</p>
              {result.openPosition && (
                <p className="text-[11px] text-violet-300 mt-2">
                  {t('openPosition')}: {formatPrice(result.openPosition.entryPrice, cur, { isFund })} →{' '}
                  {formatPrice(result.openPosition.markPrice, cur, { isFund })}
                </p>
              )}
            </div>
          </div>

          <div className="bg-[#101520] rounded-2xl p-4 overflow-x-auto">
            <h4 className="text-sm font-black text-white mb-2">
              {t('trades')} ({result.trades.length})
            </h4>
            <table className="w-full text-xs">
              <thead>
                <tr className="text-[10px] uppercase text-slate-500 text-left">
                  <th className="py-1.5">{t('colEntry')}</th>
                  <th className="py-1.5">{t('colExit')}</th>
                  <th className="py-1.5 text-right">{t('colEntryPrice')}</th>
                  <th className="py-1.5 text-right">{t('colExitPrice')}</th>
                  <th className="py-1.5 text-right">{t('colReturn')}</th>
                  <th className="py-1.5 text-right">{t('colBars')}</th>
                  <th className="py-1.5">{t('colExitReason')}</th>
                </tr>
              </thead>
              <tbody>
                {[...result.trades].reverse().map((trade) => (
                  <tr key={`${trade.entryTime}-${trade.exitTime}`} className="border-t border-white/[0.04]">
                    <td className="py-1.5 font-mono text-slate-300">{formatDate(trade.entryTime * 1000, language)}</td>
                    <td className="py-1.5 font-mono text-slate-300">{formatDate(trade.exitTime * 1000, language)}</td>
                    <td className="py-1.5 text-right font-mono text-slate-300">{formatPrice(trade.entryPrice, cur, { isFund })}</td>
                    <td className="py-1.5 text-right font-mono text-slate-300">{formatPrice(trade.exitPrice, cur, { isFund })}</td>
                    <td className={`py-1.5 text-right font-mono font-bold ${trade.returnPct >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {formatPercent(trade.returnPct, { decimals: 1 })}
                    </td>
                    <td className="py-1.5 text-right font-mono text-slate-400">{trade.bars}</td>
                    <td className="py-1.5 text-slate-400">
                      {trade.exitReason === 'STOP' ? t('exitStop') : trade.exitReason === 'TARGET' ? t('takeProfit') : t('signal')}
                    </td>
                  </tr>
                ))}
                {result.trades.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-500">
                      {t('noTrades')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
