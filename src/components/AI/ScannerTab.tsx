import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Loader2, Radar } from 'lucide-react';
import { api, isAbortError } from '../../services/api';
import { useApp } from '../../context/AppContext';
import { useT } from '../../i18n';
import messages from '../../i18n/locales/aiTabs';
import type { ScanRow, StrategyParams } from '../../types/stock';
import { displaySymbol } from '../../utils/assetUrl';
import { formatPercent, formatPrice } from '../../utils/format';
import { ActionBadge, ScoreBar } from './aiUi';

type Universe = 'BIST' | 'US' | 'ETF' | 'WATCHLIST';
type ActionFilter = 'ALL' | ScanRow['action'];

export const ScannerTab: React.FC<{ params: StrategyParams; onOpen: (symbol: string) => void }> = ({ params, onOpen }) => {
  const { language, activeWatchlist } = useApp();
  const t = useT(messages);
  const [universe, setUniverse] = useState<Universe>('BIST');
  const [rows, setRows] = useState<ScanRow[] | null>(null);
  const [failed, setFailed] = useState<{ symbol: string; error: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<ActionFilter>('ALL');
  const ctrlRef = useRef<AbortController | null>(null);

  const run = async () => {
    ctrlRef.current?.abort();
    const ctrl = new AbortController();
    ctrlRef.current = ctrl;
    setLoading(true);
    setError(null);
    try {
      if (universe === 'WATCHLIST' && activeWatchlist.symbols.length === 0) {
        throw new Error(t('watchlistEmpty'));
      }
      const res = await api.ai.scan(universe === 'WATCHLIST' ? { symbols: activeWatchlist.symbols } : { universe }, {
        params,
        signal: ctrl.signal,
      });
      setRows(res.data);
      setFailed(res.failed);
    } catch (err) {
      if (!isAbortError(err)) setError((err as Error).message);
    } finally {
      if (ctrlRef.current === ctrl) setLoading(false);
    }
  };

  useEffect(() => {
    run();
    return () => ctrlRef.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [universe]);

  const visible = useMemo(() => (rows || []).filter((r) => filter === 'ALL' || r.action === filter), [rows, filter]);
  const counts = useMemo(() => {
    const c = { BUY: 0, HOLD: 0, SELL: 0 };
    for (const r of rows || []) c[r.action]++;
    return c;
  }, [rows]);

  const universes: { id: Universe; label: string }[] = [
    { id: 'BIST', label: 'BIST' },
    { id: 'US', label: t('universeUs') },
    { id: 'ETF', label: 'ETF' },
    { id: 'WATCHLIST', label: t('universeWatchlist', { name: activeWatchlist.name }) },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 bg-[#0c1018] p-1 rounded-xl">
          {universes.map((u) => (
            <button
              key={u.id}
              onClick={() => setUniverse(u.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${universe === u.id ? 'bg-[#222c3f] text-white' : 'text-slate-400 hover:text-white'}`}
            >
              {u.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 bg-[#0c1018] p-1 rounded-xl text-[11px] font-bold">
            {(['ALL', 'BUY', 'HOLD', 'SELL'] as ActionFilter[]).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-2.5 py-1 rounded-lg ${filter === f ? 'bg-[#222c3f] text-white' : 'text-slate-400 hover:text-white'}`}
              >
                {f === 'ALL'
                  ? t('filterAll')
                  : f === 'BUY'
                    ? t('filterBuy', { count: counts.BUY })
                    : f === 'HOLD'
                      ? t('filterHold', { count: counts.HOLD })
                      : t('filterSell', { count: counts.SELL })}
              </button>
            ))}
          </div>
          <button
            onClick={run}
            disabled={loading}
            className="h-9 px-4 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-xs font-black flex items-center gap-2"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Radar className="w-4 h-4" />}
            {t('rescan')}
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 text-sm text-amber-300 bg-amber-500/10 rounded-xl px-4 py-3">
          <AlertTriangle className="w-4 h-4" /> {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl bg-[#0c1018]">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-[10px] uppercase tracking-wide text-slate-500 text-left">
              <th className="px-3 py-2.5">{t('colAsset')}</th>
              <th className="px-3 py-2.5 text-right">{t('colPrice')}</th>
              <th className="px-3 py-2.5 text-right">{t('colDay')}</th>
              <th className="px-3 py-2.5">{t('signal')}</th>
              <th className="px-3 py-2.5 min-w-[160px]">{t('colScore')}</th>
              <th className="px-3 py-2.5 text-right">{t('colConfidence')}</th>
              <th className="px-3 py-2.5 text-right">RSI</th>
              <th className="px-3 py-2.5 text-right">ATR%</th>
              <th className="px-3 py-2.5">{t('colTopReasons')}</th>
            </tr>
          </thead>
          <tbody>
            {loading && !rows && (
              <tr>
                <td colSpan={9} className="px-3 py-10 text-center text-slate-500">
                  <Loader2 className="w-5 h-5 animate-spin inline mr-2" />
                  {t('scanning')}
                </td>
              </tr>
            )}
            {rows && visible.length === 0 && (
              <tr>
                <td colSpan={9} className="px-3 py-10 text-center text-slate-500">
                  {t('noResults')}
                </td>
              </tr>
            )}
            {visible.map((r) => (
              <tr
                key={r.symbol}
                onClick={() => onOpen(r.symbol)}
                className="border-t border-white/[0.04] hover:bg-white/[0.03] cursor-pointer"
              >
                <td className="px-3 py-2.5">
                  <div className="font-mono font-black text-white">{displaySymbol(r.symbol)}</div>
                  <div className="text-[10px] text-slate-500 truncate max-w-[180px]">{r.name}</div>
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-slate-200">{formatPrice(r.price, r.currency)}</td>
                <td
                  className={`px-3 py-2.5 text-right font-mono font-bold ${(r.changePercent ?? 0) >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}
                >
                  {formatPercent(r.changePercent)}
                </td>
                <td className="px-3 py-2.5">
                  <ActionBadge action={r.action} language={language} size="sm" />
                </td>
                <td className="px-3 py-2.5">
                  <ScoreBar score={r.score} compact />
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-slate-300">{r.confidence}</td>
                <td className="px-3 py-2.5 text-right font-mono text-slate-300">{r.rsi !== null ? r.rsi.toFixed(0) : '-'}</td>
                <td className="px-3 py-2.5 text-right font-mono text-slate-300">{r.atrPercent.toFixed(2)}</td>
                <td className="px-3 py-2.5">
                  <div className="flex flex-wrap gap-1 max-w-[360px]">
                    {r.topReasons.map((reason, i) => (
                      <span
                        key={i}
                        className={`px-1.5 py-0.5 rounded text-[10px] ${reason.impact === 'positive' ? 'bg-emerald-500/10 text-emerald-300' : 'bg-rose-500/10 text-rose-300'}`}
                      >
                        {language === 'tr' ? reason.tr : reason.en}
                      </span>
                    ))}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {failed.length > 0 && (
        <p className="text-[11px] text-slate-500">
          {t('failedToLoad')}: {failed.map((f) => displaySymbol(f.symbol)).join(', ')}
        </p>
      )}
    </div>
  );
};
