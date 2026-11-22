import React, { useState, useEffect, useMemo } from 'react';
import { api, isAbortError } from '../../services/api';
import { formatPercent, formatPrice } from '../../utils/format';
import { StockQuote } from '../../types/stock';
import { useApp } from '../../context/AppContext';
import { useT } from '../../i18n';
import common from '../../i18n/locales/common';
import messages from '../../i18n/locales/screener';
import {
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Search,
  ChevronRight,
  Star,
  SlidersHorizontal,
  TrendingUp,
  TrendingDown,
  BarChart3,
  Layers,
  Globe,
  Building2,
} from 'lucide-react';

type ScreenerFilterPreset = 'ALL' | 'GAINERS' | 'LOSERS' | 'VOLUME';
type ScreenerKey = keyof typeof messages.tr;

export const ScreenerView: React.FC = () => {
  const { selectStock, formatNumber, isInWatchlist, toggleWatchlist } = useApp();
  const t = useT(messages);
  const tc = useT(common);
  const [market, setMarket] = useState<'ALL' | 'US' | 'BIST'>('ALL');
  const [filterPreset, setFilterPreset] = useState<ScreenerFilterPreset>('ALL');
  const [stocks, setStocks] = useState<StockQuote[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  // null = keep the server's order (the preset's natural ranking)
  const [sortField, setSortField] = useState<keyof StockQuote | null>(null);
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // A new preset means "show the preset's ranking", not the previous column sort.
    setSortField(null);
  }, [filterPreset]);

  useEffect(() => {
    let ctrl = new AbortController();
    const load = async (showSpinner: boolean) => {
      ctrl.abort();
      ctrl = new AbortController();
      const current = ctrl;
      if (showSpinner) setLoading(true);
      try {
        const data = await api.getScreener(market, filterPreset, current.signal);
        if (!current.signal.aborted) {
          setStocks(data);
          setError(null);
        }
      } catch (err) {
        if (!isAbortError(err)) setError((err as Error).message);
      } finally {
        if (!current.signal.aborted) setLoading(false);
      }
    };
    load(true);
    const interval = setInterval(() => load(false), 15000);
    return () => {
      clearInterval(interval);
      ctrl.abort();
    };
  }, [market, filterPreset]);

  const handleSort = (field: keyof StockQuote) => {
    if (sortField === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortOrder(field === 'symbol' || field === 'sector' || field === 'exchange' ? 'asc' : 'desc');
    }
  };

  const renderSortIcon = (field: keyof StockQuote) => {
    if (sortField !== field) {
      return <ArrowUpDown className="w-3.5 h-3.5 text-slate-500 opacity-60 group-hover:opacity-100 transition shrink-0" />;
    }
    return sortOrder === 'asc' ? (
      <ArrowUp className="w-3.5 h-3.5 text-emerald-400 font-black shrink-0" />
    ) : (
      <ArrowDown className="w-3.5 h-3.5 text-emerald-400 font-black shrink-0" />
    );
  };

  const filteredStocks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const rows = stocks.filter(
      (s) =>
        !q ||
        s.symbol.toLowerCase().includes(q) ||
        (s.shortName && s.shortName.toLowerCase().includes(q)) ||
        (s.trName && s.trName.toLowerCase().includes(q)) ||
        (s.sector && s.sector.toLowerCase().includes(q)),
    );
    if (!sortField) return rows;
    return [...rows].sort((a, b) => {
      const valA = a[sortField];
      const valB = b[sortField];
      // Unknown values always go last.
      if (valA === null || valA === undefined) return 1;
      if (valB === null || valB === undefined) return -1;
      if (typeof valA === 'string' && typeof valB === 'string') {
        return sortOrder === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
      }
      return sortOrder === 'asc' ? (valA as number) - (valB as number) : (valB as number) - (valA as number);
    });
  }, [stocks, searchQuery, sortField, sortOrder]);

  const presets: { id: ScreenerFilterPreset; label: ScreenerKey; icon: React.ReactNode }[] = [
    { id: 'ALL', label: 'presetAll', icon: <Layers className="w-3.5 h-3.5" /> },
    { id: 'GAINERS', label: 'presetGainers', icon: <TrendingUp className="w-3.5 h-3.5 text-emerald-400" /> },
    { id: 'LOSERS', label: 'presetLosers', icon: <TrendingDown className="w-3.5 h-3.5 text-rose-400" /> },
    { id: 'VOLUME', label: 'presetVolume', icon: <BarChart3 className="w-3.5 h-3.5 text-amber-400" /> },
  ];

  return (
    <div className="w-full max-w-[1720px] mx-auto px-4 sm:px-6 py-6 flex flex-col gap-5">
      {/* Top Header */}
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-3.5 bg-[#101520] px-5 py-3.5 rounded-2xl shadow-lg">
        <div className="flex items-center gap-3">
          <SlidersHorizontal className="w-6 h-6 text-emerald-400 shrink-0" />
          <div className="flex flex-col justify-center">
            <h1 className="text-lg sm:text-xl font-extrabold text-white tracking-tight leading-none">{t('title')}</h1>
            <p className="text-xs text-slate-400 mt-1 leading-tight">{t('subtitle')}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center bg-[#161d2c] p-1 rounded-xl text-xs sm:text-sm font-bold gap-1">
            <button
              onClick={() => setMarket('ALL')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg transition ${market === 'ALL' ? 'bg-[#222c3f] text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'}`}
            >
              <Globe className="w-3.5 h-3.5 text-sky-400" />
              <span>{tc('all')}</span>
            </button>
            <button
              onClick={() => setMarket('US')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg transition ${market === 'US' ? 'bg-[#222c3f] text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'}`}
            >
              <Globe className="w-3.5 h-3.5 text-cyan-400" />
              <span>NASDAQ</span>
            </button>
            <button
              onClick={() => setMarket('BIST')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg transition ${market === 'BIST' ? 'bg-[#222c3f] text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'}`}
            >
              <Building2 className="w-3.5 h-3.5 text-emerald-400" />
              <span>BIST 100</span>
            </button>
          </div>
        </div>
      </div>

      {/* Preset Strategy Filters & Search Bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 bg-[#101520] p-1 rounded-xl text-xs sm:text-sm font-bold">
          {presets.map((p) => (
            <button
              key={p.id}
              onClick={() => setFilterPreset(p.id)}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-bold transition ${
                filterPreset === p.id ? 'bg-[#1e2738] text-white shadow-sm font-extrabold' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {p.icon}
              <span>{t(p.label)}</span>
            </button>
          ))}
        </div>

        {/* Search */}
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('filterPlaceholder')}
            className="w-full bg-[#101520] hover:bg-[#141b27] focus:bg-[#182130] rounded-xl pl-9 pr-3 py-2 text-xs sm:text-sm text-white placeholder-slate-500 outline-none transition-colors"
          />
        </div>
      </div>

      {/* Results Table */}
      <div className="bg-[#101520] rounded-2xl overflow-hidden shadow-lg">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm font-sans">
            <thead className="bg-[#0e131d] text-slate-300 font-mono text-xs uppercase font-bold select-none">
              <tr>
                <th className="py-3.5 px-4 w-10"></th>
                <th onClick={() => handleSort('symbol')} className="py-3.5 px-4 cursor-pointer hover:text-white transition group">
                  <div className="flex items-center gap-1.5">
                    <span>{t('colSymbol')}</span>
                    {renderSortIcon('symbol')}
                  </div>
                </th>
                <th onClick={() => handleSort('price')} className="py-3.5 px-4 cursor-pointer hover:text-white transition group">
                  <div className="flex items-center gap-1.5">
                    <span>{tc('price')}</span>
                    {renderSortIcon('price')}
                  </div>
                </th>
                <th onClick={() => handleSort('changePercent')} className="py-3.5 px-4 cursor-pointer hover:text-white transition group">
                  <div className="flex items-center gap-1.5">
                    <span>{t('colDailyChange')}</span>
                    {renderSortIcon('changePercent')}
                  </div>
                </th>
                <th
                  onClick={() => handleSort('dayHigh')}
                  className="py-3.5 px-4 hidden md:table-cell cursor-pointer hover:text-white transition group"
                >
                  <div className="flex items-center gap-1.5">
                    <span>{tc('dayRange')}</span>
                    {renderSortIcon('dayHigh')}
                  </div>
                </th>
                <th
                  onClick={() => handleSort('volume')}
                  className="py-3.5 px-4 hidden lg:table-cell cursor-pointer hover:text-white transition group"
                >
                  <div className="flex items-center gap-1.5">
                    <span>{tc('volume')}</span>
                    {renderSortIcon('volume')}
                  </div>
                </th>
                <th
                  onClick={() => handleSort('marketCap')}
                  className="py-3.5 px-4 hidden xl:table-cell cursor-pointer hover:text-white transition group"
                >
                  <div className="flex items-center gap-1.5">
                    <span>{tc('marketCap')}</span>
                    {renderSortIcon('marketCap')}
                  </div>
                </th>
                <th
                  onClick={() => handleSort('sector')}
                  className="py-3.5 px-4 hidden sm:table-cell cursor-pointer hover:text-white transition group"
                >
                  <div className="flex items-center gap-1.5">
                    <span>{tc('sector')}</span>
                    {renderSortIcon('sector')}
                  </div>
                </th>
                <th className="py-3.5 px-4 text-right"></th>
              </tr>
            </thead>

            <tbody className="divide-y divide-white/[0.04]">
              {loading && stocks.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    {t('scanning')}
                  </td>
                </tr>
              ) : error && stocks.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-amber-300">
                    {error}
                  </td>
                </tr>
              ) : filteredStocks.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-500">
                    {t('empty')}
                  </td>
                </tr>
              ) : (
                filteredStocks.map((stock) => {
                  const isPositive = (stock.changePercent ?? 0) >= 0;

                  return (
                    <tr
                      key={stock.symbol}
                      className="hover:bg-white/[0.03] transition cursor-pointer"
                      onClick={() => selectStock(stock.symbol)}
                    >
                      <td
                        className="py-4 px-4"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleWatchlist(stock.symbol);
                        }}
                      >
                        <button className="text-slate-500 hover:text-amber-400 transition">
                          <Star className={`w-4.5 h-4.5 ${isInWatchlist(stock.symbol) ? 'fill-amber-400 text-amber-400' : ''}`} />
                        </button>
                      </td>

                      <td className="py-4 px-4">
                        <div className="flex items-center gap-3">
                          <span className="font-mono font-black text-white text-base">{stock.symbol}</span>
                          <span className="text-xs text-slate-300 font-medium truncate max-w-xs">{stock.trName || stock.shortName}</span>
                        </div>
                      </td>

                      <td className="py-4 px-4 font-mono font-bold text-white text-base">{formatPrice(stock.price, stock.currency)}</td>

                      <td className="py-4 px-4 font-mono font-bold text-sm">
                        <span
                          className={`px-2.5 py-1 rounded-lg ${isPositive ? 'text-emerald-400 bg-emerald-500/15' : 'text-rose-400 bg-rose-500/15'}`}
                        >
                          {formatPercent(stock.changePercent)}
                        </span>
                      </td>

                      <td className="py-4 px-4 font-mono text-slate-300 text-sm hidden md:table-cell">
                        {stock.dayLow !== null && stock.dayHigh !== null
                          ? `${formatPrice(stock.dayLow, stock.currency)} - ${formatPrice(stock.dayHigh, stock.currency)}`
                          : '-'}
                      </td>

                      <td className="py-4 px-4 font-mono text-slate-300 text-sm hidden lg:table-cell">{formatNumber(stock.volume)}</td>

                      <td className="py-4 px-4 font-mono text-slate-300 text-sm hidden xl:table-cell">{formatNumber(stock.marketCap)}</td>

                      <td className="py-4 px-4 text-slate-300 text-sm hidden sm:table-cell">{stock.sector || '-'}</td>

                      <td className="py-4 px-4 text-right">
                        <button
                          onClick={() => selectStock(stock.symbol)}
                          className="p-1.5 text-slate-400 hover:text-white rounded-lg transition"
                        >
                          <ChevronRight className="w-5 h-5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
