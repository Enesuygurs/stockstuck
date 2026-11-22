import React, { useState } from 'react';
import { Bell, Plus, Star, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useT } from '../../i18n';
import messages from '../../i18n/locales/portfolio';
import type { StockQuote } from '../../types/stock';
import { displaySymbol } from '../../utils/assetUrl';
import { formatPercent, formatPrice, inferCurrency } from '../../utils/format';
import { pnlColor } from './portfolioUi';

interface WatchlistPanelProps {
  quotes: Record<string, StockQuote>;
  loading: boolean;
}

/** Watchlist groups (tabs, create / delete) and live quotes of the active list. */
export const WatchlistPanel: React.FC<WatchlistPanelProps> = ({ quotes, loading }) => {
  const {
    watchlists,
    activeWatchlistId,
    setActiveWatchlistId,
    activeWatchlist,
    createWatchlist,
    deleteWatchlist,
    toggleWatchlist,
    watchlist,
    selectStock,
    openAlerts,
  } = useApp();
  const t = useT(messages);

  const [isCreatingList, setIsCreatingList] = useState(false);
  const [newListName, setNewListName] = useState('');

  const submitNewList = () => {
    if (!newListName.trim()) return;
    createWatchlist(newListName);
    setNewListName('');
    setIsCreatingList(false);
  };

  return (
    <div className="bg-[#101520] rounded-2xl overflow-hidden shadow-lg space-y-0">
      {/* Header & group tabs */}
      <div className="p-5 bg-[#0e131d] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <Star className="w-5 h-5 text-amber-400 shrink-0" />
              <div>
                <h3 className="font-black text-lg text-white tracking-tight flex items-center gap-2">
                  <span>{activeWatchlist?.name || t('watchlistFallback')}</span>
                  <span className="text-xs font-mono font-bold bg-emerald-500/15 text-emerald-400 px-2 py-0.5 rounded-full">
                    {t(watchlist.length === 1 ? 'watchlistCountOne' : 'watchlistCountMany', { count: watchlist.length })}
                  </span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">{t('watchlistSubtitle')}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 pt-1">
          {watchlists.map((group) => {
            const isActive = group.id === activeWatchlistId;
            return (
              <div
                key={group.id}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 ${
                  isActive
                    ? 'bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20 font-black'
                    : 'bg-[#141b27] hover:bg-[#182130] text-slate-300 hover:text-white'
                }`}
                onClick={() => setActiveWatchlistId(group.id)}
              >
                <Star className={`w-3 h-3 shrink-0 ${isActive ? 'text-slate-950 fill-slate-950' : 'text-amber-400'}`} />
                <span>{group.name}</span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.2 rounded-full ${
                    isActive ? 'bg-slate-950/20 text-slate-950 font-black' : 'bg-white/[0.08] text-slate-400'
                  }`}
                >
                  {group.symbols.length}
                </span>

                {/* Custom lists can be deleted (never the last one) */}
                {!group.isDefault && watchlists.length > 1 && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteWatchlist(group.id);
                    }}
                    className={`p-0.5 rounded hover:bg-black/20 transition ${isActive ? 'text-slate-950' : 'text-slate-400 hover:text-rose-400'}`}
                    title={t('deleteList')}
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}

          {isCreatingList ? (
            <div className="flex items-center gap-1.5 bg-[#141b27] p-1 rounded-xl shrink-0">
              <input
                type="text"
                value={newListName}
                onChange={(e) => setNewListName(e.target.value)}
                placeholder={t('listNamePlaceholder')}
                className="bg-transparent px-2.5 py-1 text-xs text-white placeholder-slate-500 outline-none w-28 font-bold"
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === 'Enter') submitNewList();
                  else if (e.key === 'Escape') setIsCreatingList(false);
                }}
              />
              <button
                onClick={submitNewList}
                className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition"
              >
                {t('add')}
              </button>
              <button onClick={() => setIsCreatingList(false)} className="p-1 text-slate-400 hover:text-white">
                <X className="w-3 h-3" />
              </button>
            </div>
          ) : (
            <button
              onClick={() => setIsCreatingList(true)}
              className="flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-[#141b27] hover:bg-[#192334] text-emerald-400 transition shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t('newList')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Quotes grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 p-5">
        {watchlist.length === 0 ? (
          <div className="col-span-full py-12 text-center text-slate-400 text-sm font-sans flex flex-col items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-white/[0.04] flex items-center justify-center text-slate-500">
              <Star className="w-6 h-6" />
            </div>
            <p className="font-bold text-white">{t('listEmptyTitle')}</p>
            <p className="text-xs text-slate-400 max-w-sm">{t('listEmptyHint')}</p>
          </div>
        ) : (
          watchlist.map((sym) => {
            const q = quotes[sym];
            const isTefasFund = q?.pricingType === 'DAILY_NAV' || /^[A-Z0-9]{3}\.IS$/.test(sym);
            const isBist = sym.endsWith('.IS') && !isTefasFund;
            const currency = q?.currency || inferCurrency(sym);
            const changePct = q?.changePercent ?? null;

            return (
              <div
                key={sym}
                onClick={() => selectStock(sym)}
                className="bg-[#141b27] hover:bg-[#182030] p-4 rounded-xl flex items-center justify-between cursor-pointer transition group shadow-sm"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleWatchlist(sym);
                    }}
                    className="text-amber-400 hover:text-slate-500 transition p-1 hover:bg-white/[0.06] rounded-lg shrink-0"
                    title={t('removeFromList')}
                  >
                    <Star className="w-4.5 h-4.5 fill-amber-400" />
                  </button>

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-black text-white text-base group-hover:text-emerald-400 transition">
                        {displaySymbol(sym)}
                      </span>
                      {(isBist || isTefasFund) && (
                        <span className="text-[9px] font-mono font-bold bg-white/[0.06] text-slate-400 px-1 py-0.2 rounded">
                          {isTefasFund ? 'TEFAS' : 'BIST'}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 truncate max-w-[130px] sm:max-w-[160px] font-sans font-medium">
                      {q?.trName || q?.shortName || displaySymbol(sym)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-right font-mono">
                    <div className="font-black text-white text-base">
                      {q ? formatPrice(q.price, currency, { isFund: q.pricingType === 'DAILY_NAV' }) : loading ? '...' : '-'}
                    </div>
                    <div className={`text-xs font-black inline-flex items-center gap-0.5 ${pnlColor(changePct)}`}>
                      {formatPercent(changePct)}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 pl-2">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        openAlerts(sym);
                      }}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-amber-400 hover:bg-amber-400/10 transition"
                      title={t('setAlert')}
                    >
                      <Bell className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
