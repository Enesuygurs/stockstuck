/**
 * Runs the demo AI trader on the server: scheduling, persistence and live updates.
 * The decision logic lives in trader.js.
 */
import { EventEmitter } from 'node:events';
import { getCandles, getQuote } from '../services/marketData.js';
import { confirmTrade, llmStatus, reviewPosition } from './llm.js';
import { loadJson, saveJson } from './store.js';
import { createTraderState, DEFAULT_TRADER_CONFIG, sanitizeTraderConfig, TraderEngine } from './trader.js';

const FILE = 'ai-trader.json';

export const traderEvents = new EventEmitter();
traderEvents.setMaxListeners(50);

let state = null;
let engine = null;
let timer = null;
let running = false;
let nextRunAt = null;

const market = {
  getQuote: (symbol) => getQuote(symbol),
  getCandles: (symbol, range, interval) => getCandles(symbol, range, interval),
};

const llm = {
  configured: () => llmStatus().configured,
  confirmEntry: (brief) => confirmTrade(brief),
  reviewPosition: (brief) => reviewPosition(brief),
};

function downsample(points, max) {
  if (points.length <= max) return points;
  const step = (points.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, k) => points[Math.round(k * step)]);
}

/** Trimmed state for the UI / SSE stream. */
export function getTraderSnapshot() {
  return {
    enabled: state.enabled,
    running,
    nextRunAt,
    config: state.config,
    accounts: state.accounts,
    positions: state.positions,
    trades: state.trades.slice(0, 200),
    log: state.log.slice(0, 150),
    equityHistory: downsample(state.equityHistory, 600),
    lastSignals: state.lastSignals,
    lastRunAt: state.lastRunAt,
    lastError: state.lastError,
    createdAt: state.createdAt,
    llm: llmStatus(),
    serverTime: Date.now(),
  };
}

function publish() {
  traderEvents.emit('change');
}

async function persist() {
  await saveJson(FILE, state);
}

async function runTick(trigger) {
  if (running) return { skipped: true };
  running = true;
  publish();
  try {
    const result = await engine.tick(trigger);
    return result;
  } catch (err) {
    state.lastError = err.message;
    engine.log({ type: 'ERROR', message: err.message, messageEn: err.message });
    return { error: err.message };
  } finally {
    running = false;
    await persist().catch(() => {});
    publish();
  }
}

function schedule() {
  if (timer) clearTimeout(timer);
  timer = null;
  nextRunAt = null;
  if (!state.enabled) return;
  const ms = state.config.intervalSeconds * 1000;
  nextRunAt = Date.now() + ms;
  timer = setTimeout(async () => {
    await runTick('timer');
    schedule(); // next run is scheduled only after this one finished, so ticks never overlap
    publish();
  }, ms);
  timer.unref?.();
}

export async function initTrader() {
  const saved = await loadJson(FILE, null);
  if (saved?.version === 2) {
    state = { ...createTraderState(DEFAULT_TRADER_CONFIG), ...saved, config: sanitizeTraderConfig(saved.config, DEFAULT_TRADER_CONFIG) };
  } else {
    state = createTraderState(DEFAULT_TRADER_CONFIG);
  }
  engine = new TraderEngine({ state, market, llm });
  if (state.enabled) {
    // Resume after a restart: first tick shortly after boot.
    setTimeout(() => runTick('startup').then(schedule), 5_000).unref?.();
  }
}

async function withSave(fn) {
  const result = await fn();
  await persist();
  publish();
  return result;
}

export const trader = {
  snapshot: getTraderSnapshot,

  async updateConfig(input) {
    return withSave(() => {
      state.config = sanitizeTraderConfig(input, state.config);
      if (state.enabled) schedule();
      return getTraderSnapshot();
    });
  },

  async start() {
    state.enabled = true;
    await persist();
    // Start immediately: the first tick opens positions right away when signals are live.
    runTick('start').then(schedule);
    publish();
    return getTraderSnapshot();
  },

  async stop() {
    return withSave(() => {
      state.enabled = false;
      schedule();
      return getTraderSnapshot();
    });
  },

  async runNow() {
    const result = await runTick('manual');
    if (state.enabled) schedule();
    return { state: getTraderSnapshot(), result };
  },

  async reset() {
    return withSave(() => {
      const config = state.config;
      state = createTraderState(config);
      engine = new TraderEngine({ state, market, llm });
      schedule();
      return getTraderSnapshot();
    });
  },

  async closePosition(id) {
    return withSave(async () => {
      const trade = await engine.closeById(id);
      return { trade, state: getTraderSnapshot() };
    });
  },

  async closeAll() {
    return withSave(async () => {
      for (const pos of [...state.positions]) await engine.closeById(pos.id);
      return getTraderSnapshot();
    });
  },

  async evaluate(symbol) {
    return withSave(async () => {
      const result = await engine.evaluateNow(symbol);
      return { result, state: getTraderSnapshot() };
    });
  },
};
