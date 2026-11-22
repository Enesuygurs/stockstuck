import React, { useEffect, useState } from 'react';
import { api, isAbortError } from '../services/api';
import { MarketIndexItem } from '../types/stock';
import { useApp } from '../context/AppContext';
import { formatPercent, formatPrice } from '../utils/format';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { useT } from '../i18n';
import messages from '../i18n/locales/ribbon';

export const MarketRibbon: React.FC = () => {
  const [indices, setIndices] = useState<MarketIndexItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const { selectStock } = useApp();
  const t = useT(messages);

  useEffect(() => {
    let controller: AbortController | null = null;

    const fetchIndices = async () => {
      // Never let a slow poll overlap with (and overwrite) a newer one.
      controller?.abort();
      const current = new AbortController();
      controller = current;
      try {
        const data = await api.getMarketOverview(current.signal);
        if (data && data.length > 0) {
          setIndices(data);
        }
      } catch (e) {
        if (!isAbortError(e)) console.warn('Market overview ribbon error:', e);
      } finally {
        if (!current.signal.aborted) setLoading(false);
      }
    };

    fetchIndices();
    const interval = setInterval(fetchIndices, 10000);
    return () => {
      clearInterval(interval);
      controller?.abort();
    };
  }, []);

  const renderTickerList = (list: MarketIndexItem[], prefix: string) =>
    list.map((idx, i) => {
      const cp = idx.changePercent;
      const hasChange = cp !== null && cp !== undefined && Number.isFinite(cp);
      const isPositive = hasChange && cp >= 0;
      return (
        <button
          key={`${prefix}-${idx.symbol}-${i}`}
          onClick={() => selectStock(idx.symbol, idx.assetType)}
          className="flex items-center gap-2.5 hover:bg-white/[0.08] px-4 py-2 rounded-lg transition whitespace-nowrap text-left group"
        >
          <span className="font-semibold text-sm text-slate-200 group-hover:text-white transition flex items-center gap-1.5">
            {!hasChange ? (
              <Minus className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            ) : isPositive ? (
              <TrendingUp className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            ) : (
              <TrendingDown className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            )}
            <span>{idx.displayName || idx.shortName}</span>
          </span>
          <span className="font-mono font-bold text-sm text-white">
            {/* No currency symbol: the ribbon mixes index points, FX rates and prices. */}
            {formatPrice(idx.price, null, { decimals: 2 })}
          </span>
          <span
            className={`text-xs font-mono font-bold ${!hasChange ? 'text-slate-500' : isPositive ? 'text-emerald-400' : 'text-rose-400'}`}
          >
            {formatPercent(cp)}
          </span>
        </button>
      );
    });

  return (
    <div className="w-full bg-[#080b10] py-1 overflow-hidden flex items-center select-none">
      {loading && indices.length === 0 ? (
        <div className="w-full flex justify-center py-2 text-slate-400 text-sm">
          <span>{t('loading')}</span>
        </div>
      ) : (
        <div className="ticker-marquee">
          {/* First Loop */}
          <div className="flex items-center gap-3 pr-3">{renderTickerList(indices, 'loop1')}</div>
          {/* Second Loop */}
          <div className="flex items-center gap-3 pr-3" aria-hidden="true">
            {renderTickerList(indices, 'loop2')}
          </div>
        </div>
      )}
    </div>
  );
};
