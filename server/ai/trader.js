/**
 * AI Trader engine (DEMO money only - there is no broker connection anywhere in this project).
 *
 * Pure decision logic. Market data, the clock and the optional LLM are injected, so the
 * engine can be unit-tested offline and the service layer (traderService.js) only handles
 * scheduling, persistence and streaming.
 *
 * Every tick:
 *   1. Open positions are marked to a fresh quote and managed: hard stop, break-even move
 *      after +N R, ATR trailing stop, optional take-profit, time stop, optional LLM review.
 *   2. Every symbol in the universe is scored on its latest COMPLETED bar (no repainting):
 *      held symbols are closed when the score falls to the exit threshold; new long positions
 *      are opened immediately when the score reaches the entry threshold, the market is open,
 *      the daily trend filter agrees and the risk limits allow it.
 * TRY and USD assets use separate cash accounts, so no FX conversion is needed.
 */
import { createLimiter } from '../lib/http.js';
import { DEFAULT_PARAMS, generateSignal, positionSize, sanitizeParams } from './strategy.js';

export const TIMEFRAMES = {
  '5m': { interval: '5m', range: '5d', barSeconds: 300 },
  '15m': { interval: '15m', range: '1mo', barSeconds: 900 },
  '1h': { interval: '60m', range: '3mo', barSeconds: 3600 },
  '1d': { interval: '1d', range: '1y', barSeconds: 86400 },
};

// Defaults come from a small comparison on 10 assets (1 month of 5m bars, Oct-Nov 2026):
// the daily trend filter cut losses the most. Intraday results were still slightly negative
// on average in that falling month - this is a demo / research tool, not a money machine.
export const DEFAULT_TRADER_CONFIG = Object.freeze({
  timeframe: '5m',
  intervalSeconds: 60,
  universe: ['BTC-USD', 'ETH-USD', 'SOL-USD', 'THYAO.IS', 'GARAN.IS', 'ASELS.IS', 'AAPL', 'NVDA', 'TSLA', 'SPY'],
  maxOpenPositions: 5,
  cooldownMinutes: 30,
  startingCash: { TRY: 100_000, USD: 10_000 },
  risk: {
    dailyLossLimitPct: 3, // stop opening new trades for the day after this equity drawdown (per account)
    maxHoldMinutes: 0, // 0 = no time stop
    breakEvenAtR: 1, // move the stop to entry (+costs) once price is 1R in profit; 0 = off
  },
  trendFilter: { enabled: true, minDailyScore: 0 },
  llm: { confirmEntries: false, reviewPositions: false, reviewEveryMinutes: 30 },
  params: {
    ...DEFAULT_PARAMS,
    entryScore: 35,
    exitScore: -15,
    stopAtr: 2.5,
    trailAtr: 3,
    targetAtr: 0,
    riskPerTradePct: 1,
    maxPositionPct: 20,
    commissionPct: 0.05,
    slippagePct: 0.03,
  },
});

const clampNum = (v, min, max, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const VALID_SYMBOL = /^[A-Z0-9^=._-]{1,20}$/;

export function sanitizeTraderConfig(input = {}, current = DEFAULT_TRADER_CONFIG) {
  const universe = Array.isArray(input.universe)
    ? [...new Set(input.universe.map((s) => String(s).trim().toUpperCase()).filter((s) => VALID_SYMBOL.test(s)))].slice(0, 30)
    : current.universe;
  const timeframe = TIMEFRAMES[input.timeframe] ? input.timeframe : current.timeframe;
  const risk = input.risk || {};
  const tf = input.trendFilter || {};
  const llm = input.llm || {};
  return {
    timeframe,
    intervalSeconds: Math.round(clampNum(input.intervalSeconds, 15, 3600, current.intervalSeconds)),
    universe,
    maxOpenPositions: Math.round(clampNum(input.maxOpenPositions, 1, 20, current.maxOpenPositions)),
    cooldownMinutes: clampNum(input.cooldownMinutes, 0, 7 * 24 * 60, current.cooldownMinutes),
    startingCash: {
      TRY: clampNum(input.startingCash?.TRY, 1_000, 1e9, current.startingCash.TRY),
      USD: clampNum(input.startingCash?.USD, 100, 1e8, current.startingCash.USD),
    },
    risk: {
      dailyLossLimitPct: clampNum(risk.dailyLossLimitPct, 0, 50, current.risk.dailyLossLimitPct),
      maxHoldMinutes: clampNum(risk.maxHoldMinutes, 0, 30 * 24 * 60, current.risk.maxHoldMinutes),
      breakEvenAtR: clampNum(risk.breakEvenAtR, 0, 10, current.risk.breakEvenAtR),
    },
    trendFilter: {
      enabled: typeof tf.enabled === 'boolean' ? tf.enabled : current.trendFilter.enabled,
      minDailyScore: clampNum(tf.minDailyScore, -100, 100, current.trendFilter.minDailyScore),
    },
    llm: {
      confirmEntries: typeof llm.confirmEntries === 'boolean' ? llm.confirmEntries : current.llm.confirmEntries,
      reviewPositions: typeof llm.reviewPositions === 'boolean' ? llm.reviewPositions : current.llm.reviewPositions,
      reviewEveryMinutes: clampNum(llm.reviewEveryMinutes, 5, 24 * 60, current.llm.reviewEveryMinutes),
    },
    params: sanitizeParams({ ...current.params, ...(input.params || {}) }),
  };
}

const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);

export function createTraderState(config = DEFAULT_TRADER_CONFIG, now = Date.now()) {
  const day = utcDay(now);
  return {
    version: 2,
    enabled: false,
    config: sanitizeTraderConfig(config, DEFAULT_TRADER_CONFIG),
    accounts: {
      TRY: { cash: config.startingCash.TRY, dayStartEquity: config.startingCash.TRY, day },
      USD: { cash: config.startingCash.USD, dayStartEquity: config.startingCash.USD, day },
    },
    positions: [],
    trades: [],
    log: [],
    equityHistory: [],
    lastSignals: {},
    lastRunAt: null,
    lastError: null,
    createdAt: now,
  };
}

const newId = (prefix, now) => `${prefix}_${now}_${Math.random().toString(36).slice(2, 7)}`;

export class TraderEngine {
  /**
   * @param {object} deps
   * @param {object} deps.state mutable trader state (createTraderState)
   * @param {{ getQuote: Function, getCandles: Function }} deps.market
   * @param {{ configured: () => boolean, confirmEntry: Function, reviewPosition: Function } | null} [deps.llm]
   * @param {() => number} [deps.now]
   */
  constructor({ state, market, llm = null, now = () => Date.now() }) {
    this.state = state;
    this.market = market;
    this.llm = llm;
    this.now = now;
    this.notices = new Map(); // de-duplicates repeated SKIP notices per symbol
  }

  get config() {
    return this.state.config;
  }

  get params() {
    return this.state.config.params;
  }

  get tf() {
    return TIMEFRAMES[this.config.timeframe];
  }

  // ---------------------------------------------------------------- helpers
  log(entry) {
    this.state.log.unshift({ time: this.now(), ...entry });
    if (this.state.log.length > 400) this.state.log.length = 400;
  }

  noticeOnce(symbol, key, entry) {
    if (this.notices.get(symbol) === key) return;
    this.notices.set(symbol, key);
    this.log({ symbol, ...entry });
  }

  /** Max age (seconds) of the last completed bar for the market to count as open. */
  maxStaleSeconds() {
    const bar = this.tf.barSeconds;
    if (bar >= 86400) return 5 * 86400;
    // Yahoo delays some exchanges (BIST) by ~15 minutes.
    return Math.max(3 * bar, 35 * 60);
  }

  isFreshQuote(quote) {
    if (!quote || quote.stale || !Number.isFinite(quote.price)) return false;
    if (!quote.timestamp) return true;
    return this.now() - quote.timestamp <= this.maxStaleSeconds() * 1000;
  }

  completedBars(candles) {
    const nowSec = this.now() / 1000;
    return candles.filter((c) => c.time + this.tf.barSeconds <= nowSec);
  }

  positionsValue(currency) {
    return this.state.positions
      .filter((p) => p.currency === currency)
      .reduce((sum, p) => sum + p.shares * (p.lastPrice ?? p.entryPrice), 0);
  }

  equity(currency) {
    return this.state.accounts[currency].cash + this.positionsValue(currency);
  }

  rollDay() {
    const day = utcDay(this.now());
    for (const cur of ['TRY', 'USD']) {
      const acct = this.state.accounts[cur];
      if (acct.day !== day) {
        acct.day = day;
        acct.dayStartEquity = this.equity(cur);
      }
    }
  }

  dailyLossHit(currency) {
    const limit = this.config.risk.dailyLossLimitPct;
    if (!limit) return false;
    const acct = this.state.accounts[currency];
    return this.equity(currency) <= acct.dayStartEquity * (1 - limit / 100);
  }

  inCooldown(symbol) {
    const minutes = this.config.cooldownMinutes;
    if (!minutes) return false;
    const lastExit = this.state.trades.find((t) => t.symbol === symbol && t.side === 'SELL');
    return lastExit ? this.now() - lastExit.time < minutes * 60_000 : false;
  }

  markEquity() {
    this.state.equityHistory.push({ time: this.now(), TRY: this.equity('TRY'), USD: this.equity('USD') });
    if (this.state.equityHistory.length > 5000) this.state.equityHistory.splice(0, this.state.equityHistory.length - 5000);
  }

  // ---------------------------------------------------------------- orders
  openPosition({ symbol, name, currency, price, signal, dailyScore = null, llm = null }) {
    const p = this.params;
    const acct = this.state.accounts[currency];
    const fill = price * (1 + p.slippagePct / 100);
    const whole = currency === 'TRY';
    let qty = positionSize({ equity: this.equity(currency), price: fill, atr: signal.atr, params: p, wholeShares: whole });
    const affordable = acct.cash / (fill * (1 + p.commissionPct / 100));
    qty = Math.min(qty, whole ? Math.floor(affordable) : Math.floor(affordable * 10_000) / 10_000);
    if (!(qty > 0)) {
      this.noticeOnce(symbol, `cash|${signal.asOf}`, {
        type: 'SKIP',
        message: 'Yetersiz nakit veya pozisyon boyutu sıfır',
        messageEn: 'Not enough cash or position size is zero',
      });
      return null;
    }
    const now = this.now();
    const cost = qty * fill * (1 + p.commissionPct / 100);
    acct.cash -= cost;
    const stop = fill - p.stopAtr * signal.atr;
    const pos = {
      id: newId('p', now),
      symbol,
      name: name || symbol,
      currency,
      shares: qty,
      entryPrice: fill,
      entryTime: now,
      cost,
      initialStop: stop,
      stop,
      target: p.targetAtr > 0 ? fill + p.targetAtr * signal.atr : null,
      atr: signal.atr,
      highest: fill,
      lastPrice: price,
      lastPriceAt: now,
      entryScore: signal.score,
      dailyScore,
      timeframe: this.config.timeframe,
      breakEven: false,
      lastReviewAt: now,
      llm: llm ? { approve: llm.approve, confidence: llm.confidence, rationale: llm.rationale } : null,
      review: null,
    };
    this.state.positions.push(pos);
    this.state.trades.unshift({
      id: newId('t', now),
      side: 'BUY',
      symbol,
      currency,
      shares: qty,
      price: fill,
      time: now,
      reason: 'SIGNAL',
      score: signal.score,
    });
    if (this.state.trades.length > 1000) this.state.trades.length = 1000;
    this.log({
      type: 'BUY',
      symbol,
      price: fill,
      shares: qty,
      score: signal.score,
      reasons: signal.reasons
        .filter((r) => r.impact !== 'neutral')
        .slice(0, 4)
        .map((r) => ({ tr: r.tr, en: r.en })),
    });
    return pos;
  }

  closePosition(pos, price, reason, note, noteEn) {
    const p = this.params;
    const fill = price * (1 - p.slippagePct / 100);
    const proceeds = pos.shares * fill * (1 - p.commissionPct / 100);
    const pnl = proceeds - pos.cost;
    const now = this.now();
    this.state.accounts[pos.currency].cash += proceeds;
    this.state.positions = this.state.positions.filter((x) => x.id !== pos.id);
    const risk = pos.entryPrice - pos.initialStop;
    const trade = {
      id: newId('t', now),
      side: 'SELL',
      symbol: pos.symbol,
      currency: pos.currency,
      shares: pos.shares,
      price: fill,
      time: now,
      reason,
      pnl,
      returnPct: (pnl / pos.cost) * 100,
      rMultiple: risk > 0 ? (fill - pos.entryPrice) / risk : null,
      entryPrice: pos.entryPrice,
      entryTime: pos.entryTime,
      holdMinutes: (now - pos.entryTime) / 60_000,
    };
    this.state.trades.unshift(trade);
    if (this.state.trades.length > 1000) this.state.trades.length = 1000;
    this.log({ type: 'SELL', symbol: pos.symbol, reason, price: fill, pnl, message: note, messageEn: noteEn ?? note });
    return trade;
  }

  // ---------------------------------------------------------------- position management
  async managePosition(pos) {
    let quote;
    try {
      quote = await this.market.getQuote(pos.symbol);
    } catch (err) {
      this.noticeOnce(pos.symbol, `qerr|${err.message}`, { type: 'ERROR', message: err.message, messageEn: err.message });
      return;
    }
    if (!Number.isFinite(quote?.price)) return;
    pos.lastPrice = quote.price;
    pos.lastPriceAt = this.now();
    // No fills while the market is closed; stops apply when it reopens (gaps fill at the open price).
    if (!this.isFreshQuote(quote)) return;

    const p = this.params;
    const price = quote.price;
    pos.highest = Math.max(pos.highest, price);
    const r = pos.entryPrice - pos.initialStop;

    const breakEvenAt = this.config.risk.breakEvenAtR;
    if (breakEvenAt > 0 && !pos.breakEven && r > 0 && price >= pos.entryPrice + breakEvenAt * r) {
      const costs = (2 * (p.commissionPct + p.slippagePct)) / 100;
      pos.stop = Math.max(pos.stop, pos.entryPrice * (1 + costs));
      pos.breakEven = true;
      this.log({
        type: 'STOP_MOVED',
        symbol: pos.symbol,
        price: pos.stop,
        message: `Stop başabaşa çekildi (+${breakEvenAt}R)`,
        messageEn: `Stop moved to break-even (+${breakEvenAt}R)`,
      });
    }
    if (p.trailAtr > 0) pos.stop = Math.max(pos.stop, pos.highest - p.trailAtr * pos.atr);

    if (price <= pos.stop) {
      const reason =
        pos.stop > pos.initialStop ? (pos.breakEven && pos.stop <= pos.entryPrice * 1.01 ? 'BREAKEVEN' : 'TRAILING_STOP') : 'STOP';
      this.closePosition(pos, Math.min(price, pos.stop), reason);
      return;
    }
    if (pos.target !== null && price >= pos.target) {
      this.closePosition(pos, price, 'TARGET');
      return;
    }
    const maxHold = this.config.risk.maxHoldMinutes;
    if (maxHold > 0 && this.now() - pos.entryTime > maxHold * 60_000 && price < pos.entryPrice + 0.5 * r) {
      this.closePosition(pos, price, 'TIME', `${maxHold} dk içinde beklenen hareket gelmedi`, `No follow-through within ${maxHold} min`);
      return;
    }

    const llmCfg = this.config.llm;
    if (
      llmCfg.reviewPositions &&
      this.llm?.configured() &&
      this.now() - (pos.lastReviewAt || pos.entryTime) >= llmCfg.reviewEveryMinutes * 60_000
    ) {
      pos.lastReviewAt = this.now();
      try {
        const review = await this.llm.reviewPosition(this.positionBrief(pos, price));
        pos.review = { ...review, time: this.now() };
        if (review.action === 'CLOSE' && review.confidence >= 60) {
          this.closePosition(pos, price, 'AI_REVIEW', review.rationale, review.rationale);
        } else {
          this.log({
            type: 'REVIEW',
            symbol: pos.symbol,
            message: `${review.action} (${review.confidence}): ${review.rationale}`,
            messageEn: `${review.action} (${review.confidence}): ${review.rationale}`,
          });
        }
      } catch (err) {
        this.log({
          type: 'ERROR',
          symbol: pos.symbol,
          message: `LLM değerlendirmesi alınamadı: ${err.message}`,
          messageEn: `LLM review failed: ${err.message}`,
        });
      }
    }
  }

  positionBrief(pos, price) {
    const r = pos.entryPrice - pos.initialStop;
    const sig = this.state.lastSignals[pos.symbol];
    return {
      symbol: pos.symbol,
      timeframe: pos.timeframe,
      entryPrice: pos.entryPrice,
      currentPrice: price,
      unrealizedPct: (price / pos.entryPrice - 1) * 100,
      rMultiple: r > 0 ? (price - pos.entryPrice) / r : null,
      stop: pos.stop,
      target: pos.target,
      heldMinutes: (this.now() - pos.entryTime) / 60_000,
      entryScore: pos.entryScore,
      latestScore: sig?.score ?? null,
      latestReasons: (sig?.reasons ?? []).map((r) => r.en),
      dailyTrendScore: pos.dailyScore,
    };
  }

  // ---------------------------------------------------------------- signals / entries
  async dailyTrendScore(symbol) {
    try {
      const daily = await this.market.getCandles(symbol, '1y', '1d');
      const sig = generateSignal(this.completedBarsDaily(daily.candles), sanitizeParams(this.params));
      return sig ? sig.score : null;
    } catch {
      return null;
    }
  }

  completedBarsDaily(candles) {
    const nowSec = this.now() / 1000;
    return candles.filter((c) => c.time + 86400 <= nowSec);
  }

  async loadChart(symbol) {
    try {
      const chart = await this.market.getCandles(symbol, this.tf.range, this.tf.interval);
      return { symbol, chart };
    } catch (err) {
      return { symbol, error: err.message };
    }
  }

  /**
   * Scores one symbol and acts on it. With `force`, ignores the per-bar notice de-duplication
   * (used by "evaluate now").
   */
  async processSymbol({ symbol: requested, chart, error }, { force = false } = {}) {
    if (error) {
      this.state.lastSignals[requested] = { error, updatedAt: this.now() };
      return { symbol: requested, action: 'ERROR', message: error };
    }
    const symbol = chart.symbol;
    const bars = this.completedBars(chart.candles);
    const signal = generateSignal(bars, this.params);
    if (!signal) {
      this.state.lastSignals[symbol] = { error: 'Yetersiz geçmiş veri / Not enough history', updatedAt: this.now() };
      return { symbol, action: 'ERROR', message: 'Yetersiz geçmiş veri' };
    }
    const lastBar = bars[bars.length - 1];
    const marketOpen = this.now() / 1000 - (lastBar.time + this.tf.barSeconds) <= this.maxStaleSeconds();
    this.state.lastSignals[symbol] = {
      action: signal.action,
      score: signal.score,
      confidence: signal.confidence,
      price: signal.price,
      currency: chart.currency,
      barTime: lastBar.time,
      marketOpen,
      updatedAt: this.now(),
      reasons: signal.reasons
        .filter((r) => r.impact !== 'neutral')
        .slice(0, 3)
        .map((r) => ({ tr: r.tr, en: r.en })),
    };
    if (force) this.notices.delete(symbol);

    const held = this.state.positions.find((p) => p.symbol === symbol);
    if (held) {
      if (signal.score <= this.params.exitScore && marketOpen) {
        const quote = await this.market.getQuote(symbol).catch(() => null);
        if (this.isFreshQuote(quote)) {
          this.closePosition(
            held,
            quote.price,
            'SIGNAL',
            `Skor ${signal.score} (çıkış eşiği ${this.params.exitScore})`,
            `Score ${signal.score} (exit threshold ${this.params.exitScore})`,
          );
          return { symbol, action: 'CLOSED', score: signal.score };
        }
      }
      return { symbol, action: 'HOLDING', score: signal.score };
    }

    if (signal.action !== 'BUY') return { symbol, action: 'NO_SIGNAL', score: signal.score };
    const bar = signal.asOf;
    if (!marketOpen) {
      this.noticeOnce(symbol, `closed|${bar}`, {
        type: 'SKIP',
        score: signal.score,
        message: 'AL sinyali var ama piyasa kapalı / veri eski',
        messageEn: 'BUY signal but the market is closed / data is stale',
      });
      return { symbol, action: 'MARKET_CLOSED', score: signal.score };
    }
    if (this.state.positions.length >= this.config.maxOpenPositions) {
      this.noticeOnce(symbol, `max|${bar}`, {
        type: 'SKIP',
        score: signal.score,
        message: 'Maksimum açık pozisyon sayısına ulaşıldı',
        messageEn: 'Maximum open positions reached',
      });
      return { symbol, action: 'SKIPPED', reason: 'MAX_POSITIONS', score: signal.score };
    }
    if (this.inCooldown(symbol)) return { symbol, action: 'SKIPPED', reason: 'COOLDOWN', score: signal.score };
    const currency = chart.currency;
    if (!this.state.accounts[currency]) {
      this.noticeOnce(symbol, `cur|${currency}`, {
        type: 'SKIP',
        message: `${currency} hesabı yok (yalnızca TRY / USD)`,
        messageEn: `No ${currency} account (TRY / USD only)`,
      });
      return { symbol, action: 'SKIPPED', reason: 'CURRENCY', score: signal.score };
    }
    if (this.dailyLossHit(currency)) {
      this.noticeOnce(symbol, `dll|${this.state.accounts[currency].day}`, {
        type: 'SKIP',
        message: `${currency} hesabında günlük zarar limiti (%${this.config.risk.dailyLossLimitPct}) doldu; bugün yeni işlem yok`,
        messageEn: `Daily loss limit (${this.config.risk.dailyLossLimitPct}%) hit on the ${currency} account; no new trades today`,
      });
      return { symbol, action: 'SKIPPED', reason: 'DAILY_LOSS_LIMIT', score: signal.score };
    }

    let dailyScore = null;
    if (this.config.trendFilter.enabled && this.config.timeframe !== '1d') {
      dailyScore = await this.dailyTrendScore(symbol);
      if (dailyScore === null || dailyScore < this.config.trendFilter.minDailyScore) {
        this.noticeOnce(symbol, `trend|${bar}`, {
          type: 'FILTER',
          score: signal.score,
          message: `Günlük trend filtresi: günlük skor ${dailyScore ?? '-'} < ${this.config.trendFilter.minDailyScore}`,
          messageEn: `Daily trend filter: daily score ${dailyScore ?? '-'} < ${this.config.trendFilter.minDailyScore}`,
        });
        return { symbol, action: 'FILTERED', score: signal.score, dailyScore };
      }
    }

    const quote = await this.market.getQuote(symbol).catch((err) => {
      this.log({ type: 'ERROR', symbol, message: err.message, messageEn: err.message });
      return null;
    });
    if (!this.isFreshQuote(quote)) return { symbol, action: 'MARKET_CLOSED', score: signal.score };

    let llm = null;
    if (this.config.llm.confirmEntries && this.llm?.configured()) {
      try {
        llm = await this.llm.confirmEntry({
          symbol,
          timeframe: this.config.timeframe,
          price: quote.price,
          score: signal.score,
          confidence: signal.confidence,
          components: signal.components,
          reasons: signal.reasons.map((r) => r.en),
          dailyTrendScore: dailyScore,
          plannedStop: quote.price - this.params.stopAtr * signal.atr,
          atrPercent: signal.atrPercent,
        });
        if (!llm.approve) {
          this.noticeOnce(symbol, `veto|${bar}`, { type: 'VETO', score: signal.score, message: llm.rationale, messageEn: llm.rationale });
          return { symbol, action: 'VETOED', score: signal.score, llm };
        }
      } catch (err) {
        this.log({
          type: 'ERROR',
          symbol,
          message: `LLM onayı alınamadı: ${err.message}`,
          messageEn: `LLM confirmation failed: ${err.message}`,
        });
        return { symbol, action: 'ERROR', message: err.message };
      }
    }

    const pos = this.openPosition({ symbol, name: quote.trName || quote.shortName, currency, price: quote.price, signal, dailyScore, llm });
    return pos ? { symbol, action: 'OPENED', score: signal.score, positionId: pos.id } : { symbol, action: 'SKIPPED', reason: 'SIZE' };
  }

  // ---------------------------------------------------------------- public
  async tick(trigger = 'timer') {
    this.rollDay();
    for (const pos of [...this.state.positions]) await this.managePosition(pos);

    const limit = createLimiter(4);
    const loaded = await Promise.all(this.config.universe.map((s) => limit(() => this.loadChart(s))));
    const results = [];
    for (const item of loaded) results.push(await this.processSymbol(item));

    // Drop watch entries for symbols that are no longer in the universe (and not held).
    const keep = new Set([...results.map((r) => r.symbol), ...this.state.positions.map((p) => p.symbol)]);
    for (const symbol of Object.keys(this.state.lastSignals)) if (!keep.has(symbol)) delete this.state.lastSignals[symbol];

    this.markEquity();
    this.state.lastRunAt = this.now();
    this.state.lastError = null;
    return { trigger, results };
  }

  async evaluateNow(symbol) {
    this.rollDay();
    const item = await this.loadChart(symbol);
    const result = await this.processSymbol(item, { force: true });
    this.markEquity();
    return result;
  }

  async closeById(id, reason = 'MANUAL') {
    const pos = this.state.positions.find((p) => p.id === id);
    if (!pos) return null;
    const quote = await this.market.getQuote(pos.symbol).catch(() => null);
    const price = Number.isFinite(quote?.price) ? quote.price : pos.lastPrice;
    return this.closePosition(pos, price, reason, 'Kullanıcı tarafından kapatıldı', 'Closed by the user');
  }
}
