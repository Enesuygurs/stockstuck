import React, { useMemo } from 'react';
import { Layers, Loader2, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useT } from '../../i18n';
import common from '../../i18n/locales/common';
import messages from '../../i18n/locales/portfolio';
import { displaySymbol } from '../../utils/assetUrl';
import { formatPercent, formatPrice } from '../../utils/format';
import type { EnrichedPosition } from './portfolioMath';
import type { TradeMode } from './tradeOrder';
import { formatShares, pnlColor } from './portfolioUi';
import { SortHeader } from './SortHeader';
import { useSort, type SortOrder } from './useSort';

type PositionSortField = 'symbol' | 'shares' | 'avgBuyPrice' | 'curPrice' | 'value' | 'weight' | 'change24hPct' | 'pnl';
const ASC_BY_DEFAULT: readonly PositionSortField[] = ['symbol'];

function sortPositions(positions: EnrichedPosition[], field: PositionSortField, order: SortOrder): EnrichedPosition[] {
  return [...positions].sort((a, b) => {
    if (field === 'symbol') return order === 'asc' ? a.symbol.localeCompare(b.symbol) : b.symbol.localeCompare(a.symbol);
    const valA = a[field];
    const valB = b[field];
    // Missing values (no price) always sort last.
    if (valA === null && valB === null) return 0;
    if (valA === null) return 1;
    if (valB === null) return -1;
    return order === 'asc' ? Number(valA) - Number(valB) : Number(valB) - Number(valA);
  });
}

interface PositionsTableProps {
  positions: EnrichedPosition[];
  unifiedWeights: boolean;
  loading: boolean;
  onTrade: (symbol?: string, mode?: TradeMode) => void;
}

/** Open positions with live price, value, weight, daily change and P&L, plus buy / sell / delete actions. */
export const PositionsTable: React.FC<PositionsTableProps> = ({ positions, unifiedWeights, loading, onTrade }) => {
  const { selectStock, removePosition, language } = useApp();
  const t = useT(messages);
  const tc = useT(common);
  const sort = useSort<PositionSortField>('value', 'desc', ASC_BY_DEFAULT);
  const sorted = useMemo(() => sortPositions(positions, sort.field, sort.order), [positions, sort.field, sort.order]);
  const noPriceLabel = loading ? '...' : t('priceUnavailable');
  const showLoading = loading && positions.length > 0;

  const handleDelete = (symbol: string) => {
    if (window.confirm(t('deleteConfirm', { symbol: displaySymbol(symbol) }))) removePosition(symbol);
  };

  return (
    <div className="bg-[#101520] rounded-2xl overflow-hidden shadow-lg">
      <div className="p-5 bg-[#0e131d] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Layers className="w-5 h-5 text-emerald-400 shrink-0" />
          <div>
            <h3 className="font-bold text-base text-white flex items-center gap-2">
              {t('positionsTitle', { count: positions.length })}
              {showLoading && <Loader2 className="w-4 h-4 text-slate-400 animate-spin" />}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">{showLoading ? t('loadingPrices') : t('positionsSubtitle')}</p>
          </div>
        </div>

        <button
          onClick={() => onTrade(undefined, 'BUY')}
          className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition shadow-md shadow-emerald-900/20"
        >
          <Plus className="w-4 h-4" />
          <span>{t('addPosition')}</span>
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm font-mono">
          <thead className="bg-[#0e131d] text-slate-300 text-xs uppercase font-bold select-none">
            <tr>
              <SortHeader field="symbol" label={t('colAsset')} sort={sort} className="py-4 px-4 font-sans" />
              <SortHeader field="shares" label={tc('shares')} sort={sort} className="py-4 px-4" />
              <SortHeader field="avgBuyPrice" label={t('colAvgCost')} sort={sort} className="py-4 px-4" />
              <SortHeader field="curPrice" label={t('colLastPrice')} sort={sort} className="py-4 px-4" />
              <SortHeader field="value" label={t('colMarketValue')} sort={sort} className="py-4 px-4 hidden md:table-cell" />
              <SortHeader field="weight" label={t('weight')} sort={sort} className="py-4 px-4 hidden lg:table-cell" />
              <SortHeader field="change24hPct" label={t('colDailyChange')} sort={sort} className="py-4 px-4 hidden sm:table-cell" />
              <SortHeader field="pnl" label={t('colTotalPnl')} sort={sort} className="py-4 px-4" />
              <th className="py-4 px-4 text-right font-sans">{t('colActions')}</th>
            </tr>
          </thead>

          <tbody className="divide-y divide-white/[0.04]">
            {sorted.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-12 text-center text-slate-400 font-sans text-sm">
                  {t('positionsEmpty')}
                </td>
              </tr>
            ) : (
              sorted.map((pos) => {
                const priceOpts = { isFund: pos.isFund };
                return (
                  <tr key={pos.symbol} className="hover:bg-white/[0.03] transition cursor-pointer" onClick={() => selectStock(pos.symbol)}>
                    {/* Symbol & name */}
                    <td className="py-4 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-[#222d42] flex items-center justify-center font-mono font-black text-slate-100 text-xs">
                          {displaySymbol(pos.symbol).substring(0, 3)}
                        </div>
                        <div>
                          <span className="font-mono font-black text-white text-base block leading-none">{displaySymbol(pos.symbol)}</span>
                          <span className="text-xs text-slate-400 font-sans font-medium truncate max-w-[120px] block mt-1">
                            {pos.quote?.trName || pos.quote?.shortName || displaySymbol(pos.symbol)}
                          </span>
                        </div>
                      </div>
                    </td>

                    <td className="py-4 px-4 text-slate-100 font-bold">{t('sharesQty', { shares: formatShares(pos.shares, language) })}</td>

                    <td className="py-4 px-4 text-slate-300">{formatPrice(pos.avgBuyPrice, pos.currency, priceOpts)}</td>

                    <td className="py-4 px-4 text-white font-black text-base">
                      {pos.curPrice !== null ? (
                        formatPrice(pos.curPrice, pos.currency, priceOpts)
                      ) : (
                        <span className="text-xs font-bold text-amber-400 font-sans">{noPriceLabel}</span>
                      )}
                    </td>

                    <td className="py-4 px-4 text-slate-200 font-bold hidden md:table-cell">
                      {formatPrice(pos.value, pos.currency, { decimals: 2 })}
                    </td>

                    <td
                      className="py-4 px-4 font-bold text-slate-300 hidden lg:table-cell"
                      title={unifiedWeights ? undefined : t('weightWithinCurrency', { currency: pos.currency })}
                    >
                      {pos.weight !== null ? formatPercent(pos.weight, { decimals: 1, signed: false }) : '-'}
                    </td>

                    <td className="py-4 px-4 hidden sm:table-cell">
                      {pos.change24hPct !== null ? (
                        <span
                          className={`px-2 py-0.5 rounded-md font-bold text-xs ${
                            pos.change24hPct >= 0 ? 'text-emerald-400 bg-emerald-500/15' : 'text-rose-400 bg-rose-500/15'
                          }`}
                        >
                          {formatPercent(pos.change24hPct)}
                        </span>
                      ) : (
                        <span className="text-slate-500 text-xs">-</span>
                      )}
                    </td>

                    <td className="py-4 px-4">
                      <div className={`font-black text-sm sm:text-base ${pnlColor(pos.pnl)}`}>
                        {formatPrice(pos.pnl, pos.currency, { decimals: 2, signed: true })}
                      </div>
                      <div className={`text-xs font-bold ${pnlColor(pos.pnlPct)}`}>{formatPercent(pos.pnlPct)}</div>
                    </td>

                    {/* Actions (BUY / SELL / DELETE) */}
                    <td className="py-4 px-4 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => onTrade(pos.symbol, 'BUY')}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600 text-emerald-400 hover:text-white font-bold text-xs transition"
                          title={t('buyMore')}
                        >
                          + {tc('buy')}
                        </button>
                        <button
                          onClick={() => onTrade(pos.symbol, 'SELL')}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-600/20 hover:bg-rose-600 text-rose-400 hover:text-white font-bold text-xs transition"
                          title={t('sellPosition')}
                        >
                          - {tc('sell')}
                        </button>
                        <button
                          onClick={() => handleDelete(pos.symbol)}
                          className="p-1.5 rounded-lg bg-[#141b27] hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 transition"
                          title={t('deleteRecord')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
