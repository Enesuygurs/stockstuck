import { describe, it, expect } from 'vitest';
import type { PortfolioPosition, StockQuote, TradeHistoryItem } from '../../types/stock';
import {
  allocationGroups,
  applyWeights,
  buildCurrencyBuckets,
  buildPriceHistory,
  computePortfolioStats,
  dailyChange,
  dailyTotalTry,
  dateKeyToMs,
  fxToTry,
  netPnl,
  netPnlPct,
  rankByReturn,
  replayEquityCurve,
  valuePosition,
  type PriceHistory,
} from './portfolioMath';
import { orderShares, validateTrade } from './tradeOrder';

// ---- Fixtures ------------------------------------------------------------------------------------

const quote = (symbol: string, price: number, extra: Partial<StockQuote> = {}): StockQuote => ({
  symbol,
  shortName: `${symbol} Inc`,
  longName: `${symbol} Inc`,
  currency: 'USD',
  exchange: 'TEST',
  price,
  change: null,
  changePercent: null,
  previousClose: null,
  dayHigh: null,
  dayLow: null,
  fiftyTwoWeekHigh: null,
  fiftyTwoWeekLow: null,
  volume: null,
  marketCap: null,
  timestamp: 0,
  ...extra,
});

const position = (symbol: string, shares: number, avgBuyPrice: number, currency: string, buyDate = '2026-03-02'): PortfolioPosition => ({
  symbol,
  shares,
  avgBuyPrice,
  currency,
  buyDate,
});

let tradeId = 0;
const trade = (t: Omit<TradeHistoryItem, 'id'>): TradeHistoryItem => ({ id: `t${++tradeId}`, ...t });

const sum = (xs: (number | null)[]) => xs.reduce<number>((acc, x) => acc + (x ?? 0), 0);

// ---- Position valuation ----------------------------------------------------------------------------

describe('valuePosition', () => {
  it('leaves price, value and P&L null when there is no quote (never falls back to the average cost)', () => {
    const p = valuePosition(position('AAPL', 10, 150, 'USD'), undefined);
    expect(p.curPrice).toBeNull();
    expect(p.value).toBeNull();
    expect(p.pnl).toBeNull();
    expect(p.pnlPct).toBeNull();
    expect(p.change24hPct).toBeNull();
    expect(p.change24hVal).toBeNull();
    expect(p.cost).toBe(1500);
  });

  it('treats a quote without a valid price like a missing quote', () => {
    const p = valuePosition(position('AAPL', 10, 150, 'USD'), quote('AAPL', 0));
    expect(p.value).toBeNull();
    expect(p.pnl).toBeNull();
  });

  it('values a priced position from its own quote', () => {
    const p = valuePosition(position('AAPL', 10, 150, 'USD'), quote('AAPL', 180));
    expect(p.value).toBe(1800);
    expect(p.pnl).toBe(300);
    expect(p.pnlPct).toBeCloseTo(20);
  });
});

describe('dailyChange', () => {
  it('uses price - previousClose, ignoring the quote change fields', () => {
    const q = quote('AAPL', 110, { previousClose: 100, change: 3, changePercent: 3 });
    expect(dailyChange(q, 110)).toEqual({ perShare: 10, pct: 10 });

    const p = valuePosition(position('AAPL', 5, 90, 'USD'), q);
    expect(p.change24hPct).toBeCloseTo(10);
    expect(p.change24hVal).toBeCloseTo(50);
  });

  it("falls back to the quote's own change when previousClose is missing", () => {
    const q = quote('AAPL', 110, { previousClose: null, change: 2, changePercent: 1.85 });
    expect(dailyChange(q, 110)).toEqual({ perShare: 2, pct: 1.85 });
  });

  it('is null without a price', () => {
    expect(dailyChange(quote('AAPL', 110, { previousClose: 100 }), null)).toBeNull();
    expect(dailyChange(undefined, 110)).toBeNull();
  });
});

// ---- Currency handling -------------------------------------------------------------------------------

describe('fxToTry', () => {
  it('converts TRY 1:1 and USD only with a real rate', () => {
    expect(fxToTry('TRY', null)).toBe(1);
    expect(fxToTry('USD', 32.5)).toBe(32.5);
    expect(fxToTry('USD', null)).toBeNull();
    expect(fxToTry('USD', 0)).toBeNull();
    expect(fxToTry('EUR', 32.5)).toBeNull();
  });
});

describe('dailyTotalTry', () => {
  const positions = [
    valuePosition(position('THYAO.IS', 100, 250, 'TRY'), quote('THYAO.IS', 260, { currency: 'TRY', previousClose: 255 })),
    valuePosition(position('AAPL', 2, 150, 'USD'), quote('AAPL', 180, { previousClose: 170 })),
  ];
  const buckets = buildCurrencyBuckets(positions, []);

  it('adds the daily change of every currency in TRY when a rate exists', () => {
    // TRY: 100 * 5 = 500; USD: 2 * 10 = $20 = 600 TRY at 30
    expect(dailyTotalTry(buckets, 30)).toBeCloseTo(1100);
  });

  it('is null (never mixes $ and ₺ raw) when USD cannot be converted', () => {
    expect(dailyTotalTry(buckets, null)).toBeNull();
  });
});

// ---- Allocation weights ------------------------------------------------------------------------------

describe('applyWeights', () => {
  const valued = [
    valuePosition(position('THYAO.IS', 4, 200, 'TRY'), quote('THYAO.IS', 250, { currency: 'TRY' })), // 1000 TRY
    valuePosition(position('ASELS.IS', 10, 50, 'TRY'), quote('ASELS.IS', 60, { currency: 'TRY' })), // 600 TRY
    valuePosition(position('AAPL', 1, 100, 'USD'), quote('AAPL', 100)), // 100 USD
    valuePosition(position('MSFT', 1, 300, 'USD'), quote('MSFT', 300)), // 300 USD
    valuePosition(position('NOQUOTE', 5, 10, 'USD'), undefined),
  ];

  it('with a USD/TRY rate, weights across TRY and USD positions sum to 100', () => {
    const { positions, unified, totalValueTry } = applyWeights(valued, 10);
    expect(unified).toBe(true);
    expect(totalValueTry).toBeCloseTo(1000 + 600 + 1000 + 3000);
    expect(sum(positions.map((p) => p.weight))).toBeCloseTo(100);
    const bySymbol = Object.fromEntries(positions.map((p) => [p.symbol, p.weight]));
    expect(bySymbol['THYAO.IS']).toBeCloseTo((1000 / 5600) * 100);
    expect(bySymbol.MSFT).toBeCloseTo((3000 / 5600) * 100);
    expect(bySymbol.NOQUOTE).toBeNull();
  });

  it('without a rate, weights are per currency and each currency sums to 100', () => {
    const { positions, unified, totalValueTry } = applyWeights(valued, null);
    expect(unified).toBe(false);
    expect(totalValueTry).toBeNull();
    const tryWeights = positions.filter((p) => p.currency === 'TRY').map((p) => p.weight);
    const usdWeights = positions.filter((p) => p.currency === 'USD').map((p) => p.weight);
    expect(sum(tryWeights)).toBeCloseTo(100);
    expect(sum(usdWeights)).toBeCloseTo(100);
    expect(tryWeights).toEqual([expect.closeTo(62.5), expect.closeTo(37.5)]);
    expect(usdWeights).toEqual([expect.closeTo(25), expect.closeTo(75), null]);
  });

  it('treats a TRY-only portfolio as unified even without a rate', () => {
    const { unified, positions } = applyWeights(valued.slice(0, 2), null);
    expect(unified).toBe(true);
    expect(sum(positions.map((p) => p.weight))).toBeCloseTo(100);
  });

  it('groups the allocation bar per currency only when weights are not unified', () => {
    const colors = ['red', 'blue'];
    const unified = applyWeights(valued, 10);
    expect(allocationGroups(unified.positions, unified.unified, colors)).toHaveLength(1);

    const split = applyWeights(valued, null);
    const groups = allocationGroups(split.positions, split.unified, colors);
    expect(groups.map((g) => g.currency)).toEqual(['TRY', 'USD']);
    groups.forEach((g) => expect(sum(g.items.map((i) => i.weight))).toBeCloseTo(100));
    // Unpriced positions are not drawn.
    expect(groups[1].items.map((i) => i.symbol)).toEqual(['AAPL', 'MSFT']);
  });
});

// ---- Portfolio summary ---------------------------------------------------------------------------------

describe('computePortfolioStats', () => {
  it('counts an unpriced position in cost but not in value, and flags it as missing a price', () => {
    const stats = computePortfolioStats(
      [position('AAPL', 10, 100, 'USD'), position('GONE', 5, 20, 'USD')],
      [],
      { AAPL: quote('AAPL', 110) },
      30,
    );
    const usd = stats.buckets.USD;
    expect(usd.openCost).toBe(1100);
    expect(usd.pricedCost).toBe(1000);
    expect(usd.value).toBe(1100);
    expect(usd.unrealized).toBe(100);
    expect(usd.missingPrice).toBe(1);
    const gone = stats.positions.find((p) => p.symbol === 'GONE');
    expect(gone?.pnl).toBeNull();
    expect(gone?.weight).toBeNull();
    // Unpriced positions sort last.
    expect(stats.positions.map((p) => p.symbol)).toEqual(['AAPL', 'GONE']);
  });

  it('always includes realized P&L from SELL trades, with or without open positions', () => {
    const trades = [
      trade({ symbol: 'AAPL', type: 'SELL', shares: 5, price: 120, date: '2026-03-05', realizedPnl: 100, currency: 'USD' }),
      trade({ symbol: 'AAPL', type: 'BUY', shares: 15, price: 100, date: '2026-03-02', currency: 'USD' }),
    ];
    const open = computePortfolioStats([position('AAPL', 10, 100, 'USD')], trades, { AAPL: quote('AAPL', 110) }, null);
    const usd = open.buckets.USD;
    expect(usd.realized).toBe(100);
    expect(usd.closedCost).toBe(500); // 5 * 120 - 100
    expect(netPnl(usd)).toBe(200); // 100 unrealized + 100 realized
    expect(netPnlPct(usd)).toBeCloseTo((200 / 1500) * 100);

    const closed = computePortfolioStats([], trades, {}, null);
    expect(netPnl(closed.buckets.USD)).toBe(100);
    expect(netPnlPct(closed.buckets.USD)).toBeCloseTo(20);
    expect(closed.bestPerformer).toMatchObject({ symbol: 'AAPL', closed: true, pnl: 100 });
    expect(closed.bestPerformer?.pnlPct).toBeCloseTo(20);
  });

  it('keeps realized P&L in the currency of the trade', () => {
    const buckets = buildCurrencyBuckets(
      [],
      [
        trade({ symbol: 'THYAO.IS', type: 'SELL', shares: 1, price: 300, date: '2026-03-05', realizedPnl: -20, currency: 'TRY' }),
        trade({ symbol: 'AAPL', type: 'SELL', shares: 1, price: 200, date: '2026-03-05', realizedPnl: 50, currency: 'USD' }),
      ],
    );
    expect(buckets.TRY.realized).toBe(-20);
    expect(buckets.USD.realized).toBe(50);
  });

  it('ranks best and worst performers by % return, not by amount', () => {
    const stats = computePortfolioStats(
      [position('BIG', 1000, 100, 'USD'), position('SMALL', 1, 10, 'USD'), position('LOSER', 10, 50, 'USD')],
      [],
      { BIG: quote('BIG', 110), SMALL: quote('SMALL', 20), LOSER: quote('LOSER', 40) },
      null,
    );
    // BIG earns 10,000 (+10%), SMALL earns 10 (+100%).
    expect(stats.bestPerformer?.symbol).toBe('SMALL');
    const ranking = rankByReturn(stats.positions);
    expect(ranking.map((p) => p.symbol)).toEqual(['SMALL', 'BIG', 'LOSER']);
    expect(ranking[ranking.length - 1].pnlPct).toBeCloseTo(-20);
  });
});

// ---- Equity curve replay -------------------------------------------------------------------------------

describe('replayEquityCurve', () => {
  const dates = ['2026-03-01', '2026-03-02', '2026-03-03', '2026-03-04', '2026-03-05', '2026-03-06'];
  const closes = [95, 100, 110, 120, 130, 125];
  const history = (symbol: string): PriceHistory => ({
    closes: { [symbol]: Object.fromEntries(dates.map((d, i) => [d, closes[i]])) },
    dateTimestamps: Object.fromEntries(dates.map((d, i) => [d, 1_772_323_200 + i * 86_400])),
  });

  // Stored newest-first, as the app keeps them. The SELL's stored realizedPnl (50) deliberately differs from
  // (120 - 100) * 4 = 80 that a recomputation would give.
  const trades = (currency: string): TradeHistoryItem[] => [
    trade({ symbol: 'AAA', type: 'BUY', shares: 4, price: 130, date: '2026-03-05', currency }),
    trade({ symbol: 'AAA', type: 'SELL', shares: 4, price: 120, date: '2026-03-04', realizedPnl: 50, currency }),
    trade({ symbol: 'AAA', type: 'BUY', shares: 10, price: 100, date: '2026-03-02', currency }),
  ];
  // After buy 10, sell 4, buy 4 the position holds 10 shares at avg (6*100 + 4*130) / 10 = 112.
  const openPosition = (currency: string) => position('AAA', 10, 112, currency);

  it('buys add and sells subtract on their dates, using the stored realizedPnl', () => {
    const curve = replayEquityCurve({ history: history('AAA'), trades: trades('TRY'), positions: [openPosition('TRY')], usdTryRate: null });

    // Days before the first trade are skipped.
    expect(curve.points.map((p) => p.dateKey)).toEqual(dates.slice(1));
    expect(curve.points.map((p) => p.value)).toEqual([
      0, // 03-02: 10 sh @100, close 100
      100, // 03-03: 10 sh * (110 - 100)
      170, // 03-04: 6 sh * (120 - 100) + stored realized 50 (not 80)
      230, // 03-05: 10 sh * (130 - 112) + 50
      180, // 03-06: 10 sh * (125 - 112) + 50
    ]);
    // Return base = open cost + closed cost (4 * 120 - 50 = 430).
    expect(curve.points.map((p) => p.pnlPct)).toEqual([0, 10, 16.5, 14.84, 11.61]);
    expect(curve.noPriceHistory).toEqual([]);
    expect(curve.unconvertible).toEqual([]);
  });

  it('converts USD activity at the provided rate', () => {
    const tryCurve = replayEquityCurve({
      history: history('AAA'),
      trades: trades('TRY'),
      positions: [openPosition('TRY')],
      usdTryRate: null,
    });
    const usdCurve = replayEquityCurve({
      history: history('AAA'),
      trades: trades('USD'),
      positions: [openPosition('USD')],
      usdTryRate: 30,
    });
    expect(usdCurve.points.map((p) => p.value)).toEqual(tryCurve.points.map((p) => p.value * 30));
    expect(usdCurve.points.map((p) => p.pnlPct)).toEqual(tryCurve.points.map((p) => p.pnlPct));
  });

  it('leaves out USD activity when there is no rate', () => {
    const curve = replayEquityCurve({ history: history('AAA'), trades: trades('USD'), positions: [openPosition('USD')], usdTryRate: null });
    expect(curve.points).toEqual([]);
    expect(curve.unconvertible).toEqual(['AAA']);
  });

  it('adds shares not covered by recorded trades as a buy on the position buyDate', () => {
    const curve = replayEquityCurve({
      history: history('AAA'),
      trades: [],
      positions: [position('AAA', 5, 100, 'TRY', '2026-03-03')],
      usdTryRate: null,
    });
    expect(curve.points.map((p) => p.dateKey)).toEqual(dates.slice(2));
    expect(curve.points.map((p) => p.value)).toEqual([50, 100, 150, 125]);
  });

  it('reports symbols without price history and adds a start point before a single real point', () => {
    const single: PriceHistory = { closes: { AAA: { '2026-03-06': 125 } }, dateTimestamps: { '2026-03-06': 1000 } };
    const curve = replayEquityCurve({
      history: single,
      trades: [],
      positions: [position('AAA', 1, 100, 'TRY', '2026-03-06'), position('BBB', 1, 10, 'TRY', '2026-03-06')],
      usdTryRate: null,
    });
    expect(curve.noPriceHistory).toEqual(['BBB']);
    expect(curve.points).toEqual([
      { timestamp: 1000 - 86400, dateKey: null, value: 0, pnlPct: 0 },
      { timestamp: 1000, dateKey: '2026-03-06', value: 25, pnlPct: 25 },
    ]);
  });

  it('returns an empty curve before price history has loaded', () => {
    expect(replayEquityCurve({ history: null, trades: trades('TRY'), positions: [], usdTryRate: null }).points).toEqual([]);
  });
});

describe('buildPriceHistory', () => {
  it('keys closes by UTC date and skips failed symbols and non-finite closes', () => {
    const t = Date.UTC(2026, 2, 2, 14, 30) / 1000;
    const h = buildPriceHistory(
      ['AAA', 'BBB'],
      [
        [
          { time: t, close: 10 },
          { time: t + 86400, close: NaN },
        ],
        null,
      ],
    );
    expect(h.closes).toEqual({ AAA: { '2026-03-02': 10 } });
    expect(h.dateTimestamps).toEqual({ '2026-03-02': t });
  });
});

// ---- Trade form ----------------------------------------------------------------------------------------

describe('trade form helpers', () => {
  const held = position('AAA', 10, 100, 'TRY');
  const base = { mode: 'SELL' as const, position: held, price: 120, shares: 5, date: '2026-03-05', today: '2026-03-06' };

  it('accepts a valid sale and rejects selling more than is held', () => {
    expect(validateTrade(base)).toBeNull();
    expect(validateTrade({ ...base, shares: 10.5 })).toEqual({ code: 'exceedsHolding', held: 10 });
  });

  it('rejects a sale without a position, a bad price or quantity, and a future date', () => {
    expect(validateTrade({ ...base, position: undefined })).toEqual({ code: 'noPositionToSell' });
    expect(validateTrade({ ...base, price: NaN })).toEqual({ code: 'invalidPrice' });
    expect(validateTrade({ ...base, shares: 0 })).toEqual({ code: 'invalidQuantity' });
    expect(validateTrade({ ...base, date: '2026-03-07' })).toEqual({ code: 'futureDate' });
  });

  it('derives the quantity from an amount and the price', () => {
    expect(orderShares('CASH', NaN, 1000, 300)).toBe(3.333333);
    expect(orderShares('CASH', NaN, 1000, NaN)).toBe(0);
    expect(orderShares('SHARES', 2.5, NaN, NaN)).toBe(2.5);
  });
});

describe('dateKeyToMs', () => {
  it('parses a date key as local midnight', () => {
    const d = new Date(dateKeyToMs('2026-03-02'));
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 2, 2, 0]);
    expect(dateKeyToMs('not a date')).toBeNaN();
  });
});
