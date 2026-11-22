import React, { useMemo } from 'react';
import { ExternalLink, History } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useT } from '../../i18n';
import common from '../../i18n/locales/common';
import messages from '../../i18n/locales/portfolio';
import type { TradeHistoryItem } from '../../types/stock';
import { displaySymbol } from '../../utils/assetUrl';
import { formatDate, formatPrice } from '../../utils/format';
import { currencyOf, dateKeyToMs } from './portfolioMath';
import { formatShares, pnlColor } from './portfolioUi';
import { SortHeader } from './SortHeader';
import { useSort, type SortOrder } from './useSort';

type TradeSortField = 'type' | 'symbol' | 'shares' | 'price' | 'total' | 'realizedPnl' | 'date';
const ASC_BY_DEFAULT: readonly TradeSortField[] = ['symbol', 'type'];

function sortTrades(trades: TradeHistoryItem[], field: TradeSortField, order: SortOrder): TradeHistoryItem[] {
  const dir = order === 'asc' ? 1 : -1;
  return [...trades].sort((a, b) => {
    if (field === 'total') return dir * (a.shares * a.price - b.shares * b.price);
    if (field === 'date' || field === 'symbol' || field === 'type')
      return dir * String(a[field] || '').localeCompare(String(b[field] || ''));
    return dir * ((Number(a[field]) || 0) - (Number(b[field]) || 0));
  });
}

/** Every recorded buy and sell, with the realized P&L stored on sells. */
export const TradeHistoryTable: React.FC = () => {
  const { tradeHistory, selectStock, language } = useApp();
  const t = useT(messages);
  const tc = useT(common);
  const sort = useSort<TradeSortField>('date', 'desc', ASC_BY_DEFAULT);
  const sorted = useMemo(() => sortTrades(tradeHistory, sort.field, sort.order), [tradeHistory, sort.field, sort.order]);

  return (
    <div className="bg-[#101520] rounded-2xl overflow-hidden shadow-lg">
      <div className="p-5 bg-[#0e131d] flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <History className="w-5 h-5 text-sky-400 shrink-0" />
          <div>
            <h3 className="font-bold text-base text-white">{t('historyTitle', { count: tradeHistory.length })}</h3>
            <p className="text-xs text-slate-400 mt-0.5">{t('historySubtitle')}</p>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm font-mono">
          <thead className="bg-[#0e131d] text-slate-300 text-xs uppercase font-bold select-none">
            <tr>
              <SortHeader field="type" label={t('colTradeType')} sort={sort} className="py-3 px-4 font-sans" />
              <SortHeader field="symbol" label={tc('symbol')} sort={sort} className="py-3 px-4" />
              <SortHeader field="shares" label={t('quantity')} sort={sort} className="py-3 px-4" />
              <SortHeader field="price" label={t('colTradePrice')} sort={sort} className="py-3 px-4" />
              <SortHeader field="total" label={t('colTotalAmount')} sort={sort} className="py-3 px-4" />
              <SortHeader field="realizedPnl" label={t('colRealizedPnl')} sort={sort} className="py-3 px-4" />
              <SortHeader field="date" label={tc('date')} sort={sort} className="py-3 px-4 text-right" alignRight />
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.04]">
            {sorted.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-400 text-sm font-sans">
                  {t('historyEmpty')}
                </td>
              </tr>
            ) : (
              sorted.map((trade) => {
                const isBuy = trade.type === 'BUY';
                const cur = currencyOf(trade);
                const dateMs = dateKeyToMs(trade.date);
                return (
                  <tr
                    key={trade.id}
                    onClick={() => selectStock(trade.symbol)}
                    className="hover:bg-white/[0.04] transition cursor-pointer group"
                    title={t('goToSymbolPage', { symbol: trade.symbol })}
                  >
                    <td className="py-3.5 px-4">
                      <span
                        className={`px-2.5 py-1 rounded-md font-black text-xs ${
                          isBuy ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'
                        }`}
                      >
                        {isBuy ? tc('buy') : tc('sell')}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 font-bold text-white">
                      <span className="font-mono font-black group-hover:text-emerald-400 transition inline-flex items-center gap-1.5">
                        {displaySymbol(trade.symbol)}
                        <ExternalLink className="w-3.5 h-3.5 text-slate-500 group-hover:text-emerald-400 opacity-0 group-hover:opacity-100 transition" />
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-slate-200">{t('sharesQty', { shares: formatShares(trade.shares, language) })}</td>
                    <td className="py-3.5 px-4 text-slate-200">{formatPrice(trade.price, cur)}</td>
                    <td className="py-3.5 px-4 font-bold text-white">{formatPrice(trade.shares * trade.price, cur, { decimals: 2 })}</td>
                    <td className="py-3.5 px-4">
                      {trade.realizedPnl !== undefined ? (
                        <span className={`font-black ${pnlColor(trade.realizedPnl)}`}>
                          {formatPrice(trade.realizedPnl, cur, { decimals: 2, signed: true })}
                        </span>
                      ) : (
                        <span className="text-slate-500">-</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right text-slate-400 text-xs">
                      {Number.isFinite(dateMs) ? formatDate(dateMs, language) : trade.date}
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
