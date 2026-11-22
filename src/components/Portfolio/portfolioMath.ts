/**
 * Pure portfolio calculations: no React, no i18n, no network. Covered by portfolioMath.test.ts.
 *
 * Rules every function here follows:
 * - A position without a usable quote has a null price / value / P&L. It is never valued at its average cost.
 * - Amounts are only added up within one currency. Converting USD to TRY needs a real USD/TRY rate;
 *   without one the result is null (or shown per currency), never an invented rate.
 * - Realized P&L comes from the `realizedPnl` stored on each SELL trade.
 */
import type { PortfolioPosition, StockQuote, TradeHistoryItem } from '../../types/stock';
import { inferCurrency } from '../../utils/format';

export const EPS = 1e-9;

/** USD/TRY rate, or null when it is not available. */
export type UsdTryRate = number | null;

export const validPrice = (p: number | null | undefined): p is number => typeof p === 'number' && Number.isFinite(p) && p > 0;

/** Local calendar date (YYYY-MM-DD); toISOString() would give yesterday's date after local midnight in UTC+ zones. */
export function todayStr(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** Local-midnight timestamp (ms) of a YYYY-MM-DD key (`new Date('YYYY-MM-DD')` would parse it as UTC). NaN if malformed. */
export function dateKeyToMs(dateKey: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateKey);
  if (!m) return NaN;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getTime();
}

/** The item's own currency; inferred from the symbol only for stored items that predate the currency field. */
export function currencyOf(item: { symbol: string; currency?: string | null }): string {
  return item.currency || inferCurrency(item.symbol);
}

/** Multiplier converting an amount in `currency` to TRY, or null when that is not possible. */
export function fxToTry(currency: string, usdTryRate: UsdTryRate): number | null {
  if (currency === 'TRY') return 1;
  if (currency === 'USD') return validPrice(usdTryRate) ? usdTryRate : null;
  return null;
}

// ---- Positions -----------------------------------------------------------------------------

export interface EnrichedPosition extends PortfolioPosition {
  currency: string;
  quote?: StockQuote;
  isFund: boolean;
  curPrice: number | null;
  cost: number;
  value: number | null;
  pnl: number | null;
  pnlPct: number | null;
  change24hPct: number | null;
  change24hVal: number | null;
  /** Share of the portfolio (whole portfolio in TRY, or within its own currency when there is no FX rate). */
  weight: number | null;
}

export interface DailyChange {
  perShare: number;
  pct: number | null;
}

/** Today's move of one share: price - previousClose when available, else the quote's own absolute change. */
export function dailyChange(quote: StockQuote | undefined, curPrice: number | null): DailyChange | null {
  if (!quote || curPrice === null) return null;
  if (validPrice(quote.previousClose)) {
    const perShare = curPrice - quote.previousClose;
    return { perShare, pct: (perShare / quote.previousClose) * 100 };
  }
  if (quote.change !== null && Number.isFinite(quote.change)) return { perShare: quote.change, pct: quote.changePercent };
  return null;
}

/** Values one position from its own quote. No quote (or no valid price) -> price, value and P&L are null. */
export function valuePosition(pos: PortfolioPosition, quote: StockQuote | undefined): EnrichedPosition {
  const curPrice = quote && validPrice(quote.price) ? quote.price : null;
  const cost = pos.avgBuyPrice * pos.shares;
  const value = curPrice !== null ? curPrice * pos.shares : null;
  const pnl = value !== null ? value - cost : null;
  const daily = dailyChange(quote, curPrice);
  return {
    ...pos,
    currency: currencyOf(pos),
    quote,
    isFund: quote?.pricingType === 'DAILY_NAV',
    curPrice,
    cost,
    value,
    pnl,
    pnlPct: pnl !== null && cost > 0 ? (pnl / cost) * 100 : null,
    change24hPct: daily ? daily.pct : null,
    change24hVal: daily ? daily.perShare * pos.shares : null,
    weight: null,
  };
}

// ---- Per-currency totals -------------------------------------------------------------------

export interface CurrencyBucket {
  openCost: number;
  pricedCost: number;
  value: number;
  unrealized: number;
  realized: number;
  closedCost: number;
  daily: number;
  hasDaily: boolean;
  missingPrice: number;
  positions: number;
}

export const emptyBucket = (): CurrencyBucket => ({
  openCost: 0,
  pricedCost: 0,
  value: 0,
  unrealized: 0,
  realized: 0,
  closedCost: 0,
  daily: 0,
  hasDaily: false,
  missingPrice: 0,
  positions: 0,
});

/** Totals per currency. Unpriced positions count in cost but not in value; realized P&L always counts. */
export function buildCurrencyBuckets(positions: EnrichedPosition[], trades: TradeHistoryItem[]): Record<string, CurrencyBucket> {
  const buckets: Record<string, CurrencyBucket> = {};
  const bucket = (cur: string) => (buckets[cur] ||= emptyBucket());

  positions.forEach((p) => {
    const b = bucket(p.currency);
    b.positions += 1;
    b.openCost += p.cost;
    if (p.value !== null && p.pnl !== null) {
      b.pricedCost += p.cost;
      b.value += p.value;
      b.unrealized += p.pnl;
    } else {
      b.missingPrice += 1;
    }
    if (p.change24hVal !== null) {
      b.daily += p.change24hVal;
      b.hasDaily = true;
    }
  });

  // Realized P&L always counts (stored per SELL trade), whether or not positions are still open.
  trades.forEach((t) => {
    if (t.type !== 'SELL') return;
    const pnl = t.realizedPnl ?? 0;
    const b = bucket(currencyOf(t));
    b.realized += pnl;
    b.closedCost += Math.max(0, t.shares * t.price - pnl);
  });

  return buckets;
}

/** Unrealized + realized P&L of one currency. */
export const netPnl = (b: CurrencyBucket): number => b.unrealized + b.realized;

/** Net P&L as % of the cost it was earned on (priced open cost + closed cost), or null with no cost. */
export function netPnlPct(b: CurrencyBucket): number | null {
  const base = b.pricedCost + b.closedCost;
  return base > 0 ? (netPnl(b) / base) * 100 : null;
}

/** Sum of the daily change converted to TRY, or null if any non-TRY daily change cannot be converted. */
export function dailyTotalTry(buckets: Record<string, CurrencyBucket>, usdTryRate: UsdTryRate): number | null {
  let total = 0;
  for (const [cur, b] of Object.entries(buckets)) {
    if (!b.hasDaily) continue;
    const fx = fxToTry(cur, usdTryRate);
    if (fx === null) return null;
    total += b.daily * fx;
  }
  return total;
}

// ---- Allocation weights ----------------------------------------------------------------------

export interface WeightedPositions {
  positions: EnrichedPosition[];
  /** True when every priced position converts to TRY: weights then sum to 100 across the whole portfolio. */
  unified: boolean;
  totalValueTry: number | null;
}

/**
 * Allocation weights in %. With a USD/TRY rate (or a single convertible currency) all priced positions share
 * one TRY-based 100%; otherwise each currency's positions sum to 100% on their own. Unpriced positions get null.
 */
export function applyWeights(positions: EnrichedPosition[], usdTryRate: UsdTryRate): WeightedPositions {
  const priced = positions.filter((p) => p.value !== null);
  const unified = priced.every((p) => fxToTry(p.currency, usdTryRate) !== null);
  let totalValueTry: number | null = null;
  let weightOf: (p: EnrichedPosition) => number | null;

  if (unified) {
    const tryValue = (p: EnrichedPosition) => (p.value as number) * (fxToTry(p.currency, usdTryRate) as number);
    const total = priced.reduce((acc, p) => acc + tryValue(p), 0);
    totalValueTry = total;
    weightOf = (p) => (total > 0 ? (tryValue(p) / total) * 100 : null);
  } else {
    const totals: Record<string, number> = {};
    priced.forEach((p) => {
      totals[p.currency] = (totals[p.currency] ?? 0) + (p.value as number);
    });
    weightOf = (p) => {
      const total = totals[p.currency] ?? 0;
      return total > 0 ? ((p.value as number) / total) * 100 : null;
    };
  }

  return {
    positions: positions.map((p) => ({ ...p, weight: p.value !== null ? weightOf(p) : null })),
    unified,
    totalValueTry,
  };
}

export interface AllocationItem {
  symbol: string;
  weight: number;
  color: string;
}

export interface AllocationGroup {
  /** null for the single TRY-based group. */
  currency: string | null;
  items: AllocationItem[];
}

/** Allocation bar groups: one TRY-based group, or one group per currency when there is no FX rate. */
export function allocationGroups(positions: EnrichedPosition[], unified: boolean, colors: readonly string[]): AllocationGroup[] {
  const items = positions
    .map((p, idx) => ({ symbol: p.symbol, currency: p.currency, weight: p.weight, color: colors[idx % colors.length] }))
    .filter((p): p is typeof p & { weight: number } => p.weight !== null && p.weight > 0);
  if (unified) return [{ currency: null, items: items.map(({ symbol, weight, color }) => ({ symbol, weight, color })) }];
  const groups: Record<string, AllocationItem[]> = {};
  items.forEach(({ symbol, currency, weight, color }) => {
    (groups[currency] ||= []).push({ symbol, weight, color });
  });
  return Object.entries(groups).map(([currency, groupItems]) => ({ currency, items: groupItems }));
}

// ---- Performers ------------------------------------------------------------------------------

export interface Performer {
  symbol: string;
  currency: string;
  pnl: number;
  pnlPct: number;
  weight: number | null;
  name: string | null;
  /** True when this is a closed (sold) trade rather than an open position. */
  closed: boolean;
}

/** Priced open positions ranked by % return (currency-neutral), best first; ties keep the input order. */
export function rankByReturn(positions: EnrichedPosition[]): Performer[] {
  return positions
    .filter((p): p is EnrichedPosition & { pnl: number; pnlPct: number } => p.pnl !== null && p.pnlPct !== null)
    .map((p) => ({
      symbol: p.symbol,
      currency: p.currency,
      pnl: p.pnl,
      pnlPct: p.pnlPct,
      weight: p.weight,
      name: p.quote?.trName || p.quote?.shortName || null,
      closed: false,
    }))
    .sort((a, b) => b.pnlPct - a.pnlPct);
}

/** SELL trades ranked by realized % return (realized / cost of the sold shares), best first. */
export function rankClosedTrades(trades: TradeHistoryItem[]): Performer[] {
  const ranked: Performer[] = [];
  trades.forEach((t) => {
    if (t.type !== 'SELL' || t.realizedPnl === undefined) return;
    const cost = t.shares * t.price - t.realizedPnl;
    if (cost <= 0) return;
    ranked.push({
      symbol: t.symbol,
      currency: currencyOf(t),
      pnl: t.realizedPnl,
      pnlPct: (t.realizedPnl / cost) * 100,
      weight: null,
      name: null,
      closed: true,
    });
  });
  return ranked.sort((a, b) => b.pnlPct - a.pnlPct);
}

// ---- Whole-portfolio summary -----------------------------------------------------------------

export interface PortfolioStats {
  /** Positions sorted by TRY value (unpriced last); this order also assigns the allocation colours. */
  positions: EnrichedPosition[];
  buckets: Record<string, CurrencyBucket>;
  unifiedWeights: boolean;
  totalValueTry: number | null;
  dailyTotalTry: number | null;
  bestPerformer: Performer | null;
}

export function computePortfolioStats(
  portfolio: PortfolioPosition[],
  trades: TradeHistoryItem[],
  quotes: Record<string, StockQuote>,
  usdTryRate: UsdTryRate,
): PortfolioStats {
  const valued = portfolio.map((pos) => valuePosition(pos, quotes[pos.symbol]));
  const buckets = buildCurrencyBuckets(valued, trades);
  const { positions: weighted, unified, totalValueTry } = applyWeights(valued, usdTryRate);

  const tryValue = (p: EnrichedPosition) => (p.value !== null ? p.value * (fxToTry(p.currency, usdTryRate) ?? 1) : -Infinity);
  const positions = [...weighted].sort((a, b) => tryValue(b) - tryValue(a));

  // Best performer: ranked by % return, never by raw amounts across currencies. With no open positions,
  // fall back to the best closed trade.
  const bestPerformer = rankByReturn(positions)[0] ?? (portfolio.length === 0 ? rankClosedTrades(trades)[0] : undefined) ?? null;

  return {
    positions,
    buckets,
    unifiedWeights: unified,
    totalValueTry,
    dailyTotalTry: dailyTotalTry(buckets, usdTryRate),
    bestPerformer,
  };
}

// ---- Equity curve ------------------------------------------------------------------------------

/** symbol -> date key (YYYY-MM-DD) -> daily close. */
export type CloseSeries = Record<string, Record<string, number>>;

export interface PriceHistory {
  closes: CloseSeries;
  /** date key -> candle time (unix seconds). */
  dateTimestamps: Record<string, number>;
}

/** Turns per-symbol daily candles (null = fetch failed) into close series keyed by UTC date. */
export function buildPriceHistory(symbols: string[], candleSets: ({ time: number; close: number }[] | null | undefined)[]): PriceHistory {
  const closes: CloseSeries = {};
  const dateTimestamps: Record<string, number> = {};
  symbols.forEach((sym, i) => {
    const candles = candleSets[i] || [];
    if (candles.length === 0) return;
    closes[sym] = {};
    candles.forEach((c) => {
      if (!Number.isFinite(c.close)) return;
      const dateKey = new Date(c.time * 1000).toISOString().split('T')[0];
      closes[sym][dateKey] = c.close;
      dateTimestamps[dateKey] = c.time;
    });
  });
  return { closes, dateTimestamps };
}

export interface EquityPoint {
  /** Unix seconds. */
  timestamp: number;
  /** YYYY-MM-DD, or null for the synthetic starting point added before a single real point. */
  dateKey: string | null;
  /** Net P&L (realized + unrealized) in TRY. */
  value: number;
  pnlPct: number;
}

export interface EquityCurve {
  points: EquityPoint[];
  /** Symbols left out because they have no price history. */
  noPriceHistory: string[];
  /** Symbols left out because their currency cannot be converted to TRY. */
  unconvertible: string[];
}

interface ReplayEvent {
  date: string;
  type: 'BUY' | 'SELL';
  shares: number;
  price: number;
  realizedPnl?: number;
}

/**
 * Replays the trade history over daily closes: buys add shares (average cost), sells remove them on their dates
 * and book the realized P&L stored on the SELL row. Positions holding more shares than their recorded trades
 * explain get the gap as a buy on their buyDate. Everything is converted to TRY with `usdTryRate`.
 */
export function replayEquityCurve(params: {
  history: PriceHistory | null;
  trades: TradeHistoryItem[];
  positions: PortfolioPosition[];
  usdTryRate: UsdTryRate;
  today?: string;
}): EquityCurve {
  const { history, trades, positions, usdTryRate, today = todayStr() } = params;
  const empty: EquityCurve = { points: [], noPriceHistory: [], unconvertible: [] };
  if (!history) return empty;

  const events: Record<string, ReplayEvent[]> = {};
  const currencyBySymbol: Record<string, string> = {};

  // Chronological order: by date, then by insertion (trade history is stored newest-first).
  trades
    .map((t, i) => ({ t, i }))
    .sort((a, b) => a.t.date.localeCompare(b.t.date) || b.i - a.i)
    .forEach(({ t }) => {
      const key = t.symbol.toUpperCase();
      (events[key] ||= []).push({ date: t.date, type: t.type, shares: t.shares, price: t.price, realizedPnl: t.realizedPnl });
      currencyBySymbol[key] = currencyOf(t);
    });

  // Older stored positions may hold shares not covered by recorded trades: add them as a buy on buyDate.
  positions.forEach((p) => {
    const key = p.symbol.toUpperCase();
    const evs = (events[key] ||= []);
    const net = evs.reduce((acc, e) => acc + (e.type === 'BUY' ? e.shares : -e.shares), 0);
    const gap = p.shares - net;
    if (gap > 1e-6) {
      evs.push({ date: p.buyDate || evs[0]?.date || today, type: 'BUY', shares: gap, price: p.avgBuyPrice });
      evs.sort((a, b) => a.date.localeCompare(b.date));
    }
    currencyBySymbol[key] = p.currency || currencyBySymbol[key] || inferCurrency(key);
  });

  const symbols = Object.keys(events).filter((s) => events[s].length > 0);
  const unconvertible = symbols.filter((s) => fxToTry(currencyBySymbol[s], usdTryRate) === null);
  const included = symbols.filter((s) => fxToTry(currencyBySymbol[s], usdTryRate) !== null);
  const noPriceHistory = included.filter((s) => !history.closes[s]);

  const allDates = new Set<string>();
  included.forEach((s) => Object.keys(history.closes[s] || {}).forEach((d) => allDates.add(d)));
  const sortedDates = Array.from(allDates).sort();
  if (sortedDates.length === 0 || included.length === 0) return { ...empty, noPriceHistory, unconvertible };

  const earliestActivity = included.map((s) => events[s][0].date).sort()[0] || sortedDates[0];
  let validDates = sortedDates.filter((d) => d >= earliestActivity);
  if (validDates.length === 0) validDates = [sortedDates[sortedDates.length - 1]];

  const state: Record<
    string,
    { idx: number; shares: number; avg: number; realized: number; closedCost: number; lastPrice: number | null }
  > = {};
  const firstClose: Record<string, number | null> = {};
  included.forEach((s) => {
    state[s] = { idx: 0, shares: 0, avg: 0, realized: 0, closedCost: 0, lastPrice: null };
    const series = history.closes[s];
    const firstDate = series ? Object.keys(series).sort()[0] : undefined;
    firstClose[s] = firstDate ? series[firstDate] : null;
  });

  const points: EquityPoint[] = validDates.map((dateKey) => {
    let unrealized = 0;
    let openCost = 0;
    let realized = 0;
    let closedCost = 0;

    included.forEach((s) => {
      const st = state[s];
      const evs = events[s];
      while (st.idx < evs.length && evs[st.idx].date <= dateKey) {
        const e = evs[st.idx];
        if (e.type === 'BUY') {
          const total = st.shares + e.shares;
          st.avg = total > EPS ? (st.shares * st.avg + e.shares * e.price) / total : e.price;
          st.shares = total;
        } else {
          const sold = Math.min(e.shares, st.shares);
          // Use the realized P&L stored with the trade; recompute only for legacy rows without it.
          const pnl = e.realizedPnl ?? (e.price - st.avg) * sold;
          st.realized += pnl;
          st.closedCost += Math.max(0, e.shares * e.price - pnl);
          st.shares = Math.max(0, st.shares - e.shares);
        }
        st.idx++;
      }

      const px = history.closes[s]?.[dateKey];
      if (px !== undefined) st.lastPrice = px;
      const price = st.lastPrice ?? firstClose[s];
      const fx = fxToTry(currencyBySymbol[s], usdTryRate) as number;

      if (st.shares > EPS && price !== null) {
        unrealized += st.shares * (price - st.avg) * fx;
        openCost += st.shares * st.avg * fx;
      }
      realized += st.realized * fx;
      closedCost += st.closedCost * fx;
    });

    const net = unrealized + realized;
    const base = openCost + closedCost;
    return {
      timestamp: history.dateTimestamps[dateKey] || new Date(dateKey).getTime() / 1000,
      dateKey,
      value: Number(net.toFixed(2)),
      pnlPct: base > 0 ? Number(((net / base) * 100).toFixed(2)) : 0,
    };
  });

  if (points.length === 1) {
    points.unshift({ timestamp: points[0].timestamp - 86400, dateKey: null, value: 0, pnlPct: 0 });
  }

  return { points, noPriceHistory, unconvertible };
}
