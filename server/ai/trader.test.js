import { beforeEach, describe, expect, it, vi } from 'vitest';

// Signals are controlled per test so every scenario is deterministic.
const signals = { intraday: null, daily: null };
vi.mock('./strategy.js', async (importOriginal) => {
  const original = await importOriginal();
  return {
    ...original,
    // Daily candles in the fake market end at 999, intraday ones do not.
    generateSignal: vi.fn((bars) => (bars.length && bars[bars.length - 1].close === 999 ? signals.daily : signals.intraday)),
  };
});

const { TraderEngine, createTraderState, DEFAULT_TRADER_CONFIG, sanitizeTraderConfig } = await import('./trader.js');

const NOW = Date.UTC(2026, 10, 16, 12, 0, 0);
const BAR = 300;
// Shared fake clock for the engine and the fake market.
const clock = { now: NOW };

function bars(count, lastEndSec, close = 100) {
  // Bars are complete when time + BAR <= now; the last one ends at lastEndSec.
  return Array.from({ length: count }, (_, i) => {
    const time = lastEndSec - (count - i) * BAR;
    return { time, open: close, high: close + 1, low: close - 1, close, volume: 1000 };
  });
}

function makeSignal(overrides = {}) {
  return {
    action: 'BUY',
    score: 60,
    previousScore: 40,
    confidence: 70,
    price: 100,
    atr: 2,
    atrPercent: 2,
    rsi: 60,
    adx: 30,
    plan: { stop: 95, target: null, riskReward: null, exampleShares: 1 },
    components: { trend: 0.6, momentum: 0.5, meanReversion: 0 },
    reasons: [{ impact: 'positive', tr: 'Trend yukarı', en: 'Trend up' }],
    asOf: NOW / 1000 - BAR,
    bars: 300,
    ...overrides,
  };
}

function makeMarket({ price = 100, currency = 'USD', lastBarAgeSec = 60, quoteAgeMs = 10_000 } = {}) {
  const m = {
    price,
    quoteAgeMs,
    getQuote: vi.fn(async (symbol) => ({ symbol, price: m.price, currency, timestamp: clock.now - m.quoteAgeMs, trName: symbol })),
    getCandles: vi.fn(async (symbol, _range, interval) => ({
      symbol,
      currency,
      candles:
        interval === '1d'
          ? bars(260, NOW / 1000 - 86400, 999).map((c, i, arr) => ({ ...c, time: NOW / 1000 - (arr.length - i + 1) * 86400 }))
          : bars(300, NOW / 1000 - lastBarAgeSec),
    })),
  };
  return m;
}

function makeEngine({ market = makeMarket(), config = {}, llm = null } = {}) {
  const base = sanitizeTraderConfig({ ...DEFAULT_TRADER_CONFIG, universe: ['AAPL'], ...config }, DEFAULT_TRADER_CONFIG);
  const state = createTraderState(base, NOW);
  const engine = new TraderEngine({ state, market, llm, now: () => clock.now });
  return { engine, state, market, clock };
}

beforeEach(() => {
  clock.now = NOW;
  signals.intraday = makeSignal();
  signals.daily = makeSignal({ score: 40 });
});

describe('entries', () => {
  it('opens a position immediately on a BUY signal when the market is open', async () => {
    const { engine, state } = makeEngine();
    await engine.tick();
    expect(state.positions).toHaveLength(1);
    const pos = state.positions[0];
    expect(pos.symbol).toBe('AAPL');
    expect(pos.entryPrice).toBeCloseTo(100 * (1 + DEFAULT_TRADER_CONFIG.params.slippagePct / 100));
    expect(pos.stop).toBeCloseTo(pos.entryPrice - DEFAULT_TRADER_CONFIG.params.stopAtr * 2);
    expect(state.accounts.USD.cash).toBeLessThan(10_000);
    expect(state.trades[0]).toMatchObject({ side: 'BUY', symbol: 'AAPL' });
  });

  it('sizes the position by risk per trade and the max position cap', async () => {
    const { engine, state } = makeEngine({ config: { params: { riskPerTradePct: 1, maxPositionPct: 100, stopAtr: 2.5 } } });
    await engine.tick();
    // risk 1% of 10,000 = 100; stop distance 2.5 * ATR(2) = 5 -> 20 shares
    expect(state.positions[0].shares).toBeCloseTo(20, 1);
  });

  it('does not open when the latest bar is stale (market closed)', async () => {
    const { engine, state } = makeEngine({ market: makeMarket({ lastBarAgeSec: 6 * 3600 }) });
    await engine.tick();
    expect(state.positions).toHaveLength(0);
    expect(state.lastSignals.AAPL.marketOpen).toBe(false);
    expect(state.log.some((l) => l.type === 'SKIP')).toBe(true);
  });

  it('respects the daily trend filter', async () => {
    signals.daily = makeSignal({ score: -30 });
    const { engine, state } = makeEngine();
    await engine.tick();
    expect(state.positions).toHaveLength(0);
    expect(state.log[0].type).toBe('FILTER');
  });

  it('ignores the trend filter when disabled', async () => {
    signals.daily = makeSignal({ score: -30 });
    const { engine, state } = makeEngine({ config: { trendFilter: { enabled: false, minDailyScore: 0 } } });
    await engine.tick();
    expect(state.positions).toHaveLength(1);
  });

  it('does not open on HOLD signals', async () => {
    signals.intraday = makeSignal({ action: 'HOLD', score: 10 });
    const { engine, state } = makeEngine();
    await engine.tick();
    expect(state.positions).toHaveLength(0);
  });

  it('stops opening new trades after the daily loss limit', async () => {
    const { engine, state } = makeEngine({ config: { risk: { dailyLossLimitPct: 3, maxHoldMinutes: 0, breakEvenAtR: 1 } } });
    state.accounts.USD.cash = 9_600; // -4% vs dayStartEquity 10,000
    await engine.tick();
    expect(state.positions).toHaveLength(0);
    expect(state.log[0].message).toContain('günlük zarar limiti');
  });

  it('respects the maximum number of open positions', async () => {
    const { engine, state } = makeEngine({ config: { universe: ['AAPL', 'MSFT'], maxOpenPositions: 1 } });
    await engine.tick();
    expect(state.positions).toHaveLength(1);
  });

  it('lets the LLM veto an entry', async () => {
    const llm = {
      configured: () => true,
      confirmEntry: vi.fn(async () => ({ approve: false, confidence: 80, rationale: 'too extended' })),
      reviewPosition: vi.fn(),
    };
    const { engine, state } = makeEngine({
      llm,
      config: { llm: { confirmEntries: true, reviewPositions: false, reviewEveryMinutes: 30 } },
    });
    await engine.tick();
    expect(llm.confirmEntry).toHaveBeenCalledOnce();
    expect(state.positions).toHaveLength(0);
    expect(state.log[0].type).toBe('VETO');
  });
});

describe('exits', () => {
  async function opened(opts) {
    const ctx = makeEngine(opts);
    await ctx.engine.tick();
    expect(ctx.state.positions).toHaveLength(1);
    signals.intraday = makeSignal({ action: 'HOLD', score: 0 });
    return ctx;
  }

  it('closes at the stop loss', async () => {
    const { engine, state, market } = await opened();
    market.price = 90;
    await engine.tick();
    expect(state.positions).toHaveLength(0);
    expect(state.trades[0]).toMatchObject({ side: 'SELL', reason: 'STOP' });
    expect(state.trades[0].pnl).toBeLessThan(0);
  });

  it('moves the stop to break-even after +1R and trails it', async () => {
    const { engine, state, market } = await opened({ config: { params: { trailAtr: 3, stopAtr: 2.5 } } });
    const pos = state.positions[0];
    const r = pos.entryPrice - pos.initialStop; // 5
    market.price = pos.entryPrice + r + 0.5;
    await engine.tick();
    expect(pos.breakEven).toBe(true);
    expect(pos.stop).toBeGreaterThanOrEqual(pos.entryPrice);
    market.price = 120;
    await engine.tick();
    expect(pos.stop).toBeCloseTo(120 - 3 * 2);
    market.price = 113;
    await engine.tick();
    expect(state.positions).toHaveLength(0);
    expect(state.trades[0].reason).toBe('TRAILING_STOP');
    expect(state.trades[0].pnl).toBeGreaterThan(0);
  });

  it('closes on a signal reversal', async () => {
    const { engine, state } = await opened();
    signals.intraday = makeSignal({ action: 'SELL', score: -60 });
    await engine.tick();
    expect(state.positions).toHaveLength(0);
    expect(state.trades[0].reason).toBe('SIGNAL');
  });

  it('applies the time stop when the trade does not move', async () => {
    const { engine, state, clock } = await opened({ config: { risk: { dailyLossLimitPct: 3, maxHoldMinutes: 60, breakEvenAtR: 1 } } });
    clock.now = NOW + 61 * 60_000;
    await engine.tick();
    expect(state.trades[0].reason).toBe('TIME');
  });

  it('does not fill exits while quotes are stale', async () => {
    const { engine, state, market } = await opened();
    market.price = 50;
    market.quoteAgeMs = 3 * 3600_000;
    await engine.tick();
    expect(state.positions).toHaveLength(1);
    expect(state.positions[0].lastPrice).toBe(50);
  });

  it('lets the LLM review close a position', async () => {
    const llm = {
      configured: () => true,
      confirmEntry: vi.fn(async () => ({ approve: true, confidence: 70, rationale: 'ok' })),
      reviewPosition: vi.fn(async () => ({ action: 'CLOSE', confidence: 75, rationale: 'momentum faded' })),
    };
    const { engine, state, clock } = await opened({
      llm,
      config: { llm: { confirmEntries: true, reviewPositions: true, reviewEveryMinutes: 30 } },
    });
    clock.now = NOW + 31 * 60_000;
    await engine.tick();
    expect(llm.reviewPosition).toHaveBeenCalledOnce();
    expect(state.trades[0].reason).toBe('AI_REVIEW');
  });

  it('closes manually by id and only loses the round-trip costs at a flat price', async () => {
    const { engine, state } = await opened();
    const id = state.positions[0].id;
    const trade = await engine.closeById(id);
    expect(trade.reason).toBe('MANUAL');
    const p = DEFAULT_TRADER_CONFIG.params;
    const costPct = 2 * (p.commissionPct + p.slippagePct);
    expect(trade.returnPct).toBeLessThan(0);
    expect(trade.returnPct).toBeGreaterThan(-costPct - 0.01);
    expect(state.accounts.USD.cash).toBeCloseTo(10_000 + trade.pnl, 6);
  });

  it('honours the re-entry cooldown after an exit', async () => {
    const { engine, state, market } = await opened();
    market.price = 90;
    await engine.tick(); // stopped out
    signals.intraday = makeSignal();
    market.price = 100;
    await engine.tick();
    expect(state.positions).toHaveLength(0);
  });
});

describe('config', () => {
  it('sanitises user input', () => {
    const cfg = sanitizeTraderConfig(
      { timeframe: '7m', intervalSeconds: 1, universe: ['aapl', 'bad sym!', 'AAPL'], maxOpenPositions: 999 },
      DEFAULT_TRADER_CONFIG,
    );
    expect(cfg.timeframe).toBe(DEFAULT_TRADER_CONFIG.timeframe);
    expect(cfg.intervalSeconds).toBe(15);
    expect(cfg.universe).toEqual(['AAPL']);
    expect(cfg.maxOpenPositions).toBe(20);
  });
});
