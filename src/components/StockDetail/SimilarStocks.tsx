import React, { useEffect, useState } from 'react';
import { AssetType, StockQuote } from '../../types/stock';
import { api, isAbortError } from '../../services/api';
import { useApp } from '../../context/AppContext';
import { useT } from '../../i18n';
import messages from '../../i18n/locales/stock';
import { formatPercent, formatPrice } from '../../utils/format';
import { displaySymbol } from '../../utils/assetUrl';
import { Sparkles, TrendingUp, TrendingDown, Star, ArrowUpRight } from 'lucide-react';

interface SimilarStocksProps {
  /** API symbol of the asset being viewed */
  currentSymbol: string;
  type?: AssetType;
}

export const SimilarStocks: React.FC<SimilarStocksProps> = ({ currentSymbol, type }) => {
  const { selectStock, toggleWatchlist, isInWatchlist } = useApp();
  const t = useT(messages);
  const [peers, setPeers] = useState<StockQuote[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    const ctrl = new AbortController();
    setPeers([]);
    setLoading(true);

    api
      .getSimilarStocks(currentSymbol, { type, signal: ctrl.signal })
      .then((data: StockQuote[]) => {
        if (!ctrl.signal.aborted) setPeers(data || []);
      })
      .catch((err) => {
        if (!isAbortError(err)) console.warn('Similar assets error:', err);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });

    return () => ctrl.abort();
  }, [currentSymbol, type]);

  const title = t('peersTitle');
  const subtitle = t('peersSubtitle');

  if (loading) {
    return (
      <div className="bg-[#101520] rounded-2xl p-5 sm:p-6 shadow-lg flex flex-col gap-4">
        <div className="flex items-center gap-2.5">
          <Sparkles className="w-5 h-5 text-emerald-400 animate-spin shrink-0" />
          <div className="flex flex-col">
            <h3 className="font-bold text-base text-white">{title}</h3>
            <p className="text-xs text-slate-400">{t('peersLoading')}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="bg-[#141b27] p-4 rounded-xl h-32 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (peers.length === 0) return null;

  return (
    <div className="bg-[#101520] rounded-2xl p-5 sm:p-6 shadow-lg flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-center gap-2.5 pb-3 border-b border-white/[0.08]">
        <Sparkles className="w-5 h-5 text-emerald-400 shrink-0" />
        <div className="flex flex-col justify-center">
          <h3 className="font-bold text-base text-white leading-tight">{title}</h3>
          <p className="text-xs text-slate-400 mt-0.5 leading-tight">{subtitle}</p>
        </div>
      </div>

      {/* Soft Flat Grid of Similar Asset Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
        {peers.map((peer) => {
          const pct = peer.changePercent;
          const hasPct = typeof pct === 'number' && Number.isFinite(pct);
          const isPos = hasPct && pct >= 0;
          const isFav = isInWatchlist(peer.symbol);
          const short = displaySymbol(peer.symbol);

          return (
            <div
              key={peer.symbol}
              onClick={() => {
                // Navigates to getAssetUrl(symbol, assetType) so a fund peer opens as a fund.
                selectStock(peer.symbol, peer.assetType);
              }}
              className="bg-[#141b27] hover:bg-[#182030] p-4 rounded-xl flex flex-col justify-between gap-3 cursor-pointer transition shadow-sm group"
            >
              {/* Top Row: Symbol, Star */}
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-white/[0.08] group-hover:border-white/[0.12] transition">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#222d42] flex items-center justify-center font-mono font-black text-xs text-slate-100 group-hover:bg-emerald-500/20 group-hover:text-emerald-400 transition">
                    {short.substring(0, 3)}
                  </div>
                  <div>
                    <span className="font-mono font-black text-base text-white group-hover:text-emerald-400 transition block leading-none">
                      {short}
                    </span>
                    <span className="text-xs text-slate-400 font-sans font-medium truncate max-w-[120px] block mt-1">
                      {peer.trName || peer.shortName || peer.longName || short}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleWatchlist(peer.symbol);
                  }}
                  className={`p-1.5 rounded-lg transition ${isFav ? 'text-amber-400' : 'text-slate-500 hover:text-slate-300'}`}
                  title={isFav ? t('peerWatchlistRemove') : t('peerWatchlistAdd')}
                >
                  <Star className={`w-4 h-4 ${isFav ? 'fill-amber-400' : ''}`} />
                </button>
              </div>

              {/* Bottom Row: Price & daily change */}
              <div className="flex items-end justify-between pt-1">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">{t('peerPrice')}</span>
                  <span className="font-mono font-black text-white text-base">
                    {formatPrice(peer.price, peer.currency, { isFund: peer.pricingType === 'DAILY_NAV' })}
                  </span>
                </div>

                <div className="flex flex-col items-end">
                  <span
                    className={`flex items-center font-mono text-xs font-bold px-2 py-0.5 rounded-md ${
                      !hasPct
                        ? 'text-slate-300 bg-slate-500/15'
                        : isPos
                          ? 'text-emerald-400 bg-emerald-500/15'
                          : 'text-rose-400 bg-rose-500/15'
                    }`}
                  >
                    {hasPct && (isPos ? <TrendingUp className="w-3 h-3 mr-0.5" /> : <TrendingDown className="w-3 h-3 mr-0.5" />)}
                    {formatPercent(pct)}
                  </span>
                  <span className="text-[10px] text-slate-400 flex items-center gap-0.5 mt-1 group-hover:text-emerald-400 transition font-medium">
                    <span>{t('peerView')}</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
