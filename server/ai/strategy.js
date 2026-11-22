/**
 * Multi-factor signal model used by the AI Trading page, the backtester and the paper bot.
 *
 * score ∈ [-100, 100] = weighted mix of three normalised factor groups:
 *   trend          price vs EMA50, EMA50 vs EMA200, EMA20 slope        (scaled by ADX trend strength)
 *   momentum       RSI(14), MACD histogram / ATR, 20-bar rate of change (scaled by volatility)
 *   meanReversion  Bollinger %B (contrarian; down-weighted in strong trends)
 *
 * All inputs are causal series, so scoreAt(features, i) only sees bars 0..i.
 */
import { adxSeries, atrSeries, bollingerSeries, emaSeries, macdSeries, rocSeries, rsiSeries, smaSeries } from '../services/technical.js';

// Defaults picked from a small comparison of 5 rule sets on 12 assets over 5 years
// (trend-following with a wide trailing stop did best on Sharpe). Not optimised - and no rule
// set beat buy-and-hold on strongly trending assets in that comparison.
export const DEFAULT_PARAMS = Object.freeze({
  entryScore: 25, // score needed to open a long position
  exitScore: -20, // close when score drops to/below this
  stopAtr: 3, // initial stop distance in ATRs
  targetAtr: 0, // take-profit distance in ATRs (0 = none, let the trailing stop exit)
  trailAtr: 4, // trailing stop distance in ATRs from the highest close (0 = off)
  riskPerTradePct: 1, // % of equity lost if the initial stop is hit (paper bot sizing)
  maxPositionPct: 20, // max % of equity in one position (paper bot sizing)
  commissionPct: 0.1, // per side
  slippagePct: 0.05, // per side
});

const LIMITS = {
  entryScore: [5, 95],
  exitScore: [-90, 30],
  stopAtr: [0.5, 8],
  targetAtr: [0, 20],
  trailAtr: [0, 10],
  riskPerTradePct: [0.1, 10],
  maxPositionPct: [1, 100],
  commissionPct: [0, 2],
  slippagePct: [0, 2],
};

export function sanitizeParams(input = {}) {
  const out = { ...DEFAULT_PARAMS };
  for (const [key, [min, max]] of Object.entries(LIMITS)) {
    const v = Number(input[key]);
    if (Number.isFinite(v)) out[key] = Math.min(max, Math.max(min, v));
  }
  if (out.exitScore >= out.entryScore) out.exitScore = out.entryScore - 5;
  return out;
}

const clamp = (v, lo = -1, hi = 1) => Math.min(hi, Math.max(lo, v));

export function computeFeatures(candles) {
  const closes = candles.map((c) => c.close);
  const highs = candles.map((c) => c.high);
  const lows = candles.map((c) => c.low);
  const volumes = candles.map((c) => (Number.isFinite(c.volume) ? c.volume : 0));
  const hasVolume = volumes.filter((v) => v > 0).length > candles.length * 0.8;
  return {
    candles,
    closes,
    ema20: emaSeries(closes, 20),
    ema50: emaSeries(closes, 50),
    ema200: emaSeries(closes, 200),
    rsi: rsiSeries(closes, 14),
    macd: macdSeries(closes),
    bb: bollingerSeries(closes, 20, 2),
    atr: atrSeries(highs, lows, closes, 14),
    adx: adxSeries(highs, lows, closes, 14).adx,
    roc20: rocSeries(closes, 20),
    volSma: hasVolume ? smaSeries(volumes, 20) : null,
    volumes,
  };
}

/** Minimum bars before a score can be produced. */
export const WARMUP_BARS = 50;

/**
 * @returns {null | { score, components, reasons, atr, atrPct, price }}
 */
export function scoreAt(f, i, { withReasons = false } = {}) {
  if (i < WARMUP_BARS) return null;
  const price = f.closes[i];
  const atr = f.atr[i];
  const ema20 = f.ema20[i];
  const ema50 = f.ema50[i];
  if (!price || !atr || ema20 === null || ema50 === null) return null;

  // Floor volatility so ultra-smooth series (money-market funds) do not explode the ratios.
  const atrPct = Math.max(atr / price, 0.002);
  const reasons = [];
  const note = (impact, tr, en) => withReasons && reasons.push({ impact, tr, en });

  // ---- Trend ----
  const trendParts = [];
  const distEma50 = price / ema50 - 1;
  trendParts.push(clamp(distEma50 / (2 * atrPct)));
  note(
    distEma50 >= 0 ? 'positive' : 'negative',
    `Fiyat 50 günlük EMA'nın %${Math.abs(distEma50 * 100).toFixed(1)} ${distEma50 >= 0 ? 'üzerinde' : 'altında'}`,
    `Price is ${Math.abs(distEma50 * 100).toFixed(1)}% ${distEma50 >= 0 ? 'above' : 'below'} the 50-day EMA`,
  );

  const ema200 = f.ema200[i];
  if (ema200 !== null) {
    const golden = ema50 > ema200;
    trendParts.push(golden ? 1 : -1);
    note(
      golden ? 'positive' : 'negative',
      golden
        ? "50 günlük EMA, 200 günlük EMA'nın üzerinde (altın kesişim yapısı)"
        : "50 günlük EMA, 200 günlük EMA'nın altında (ölüm kesişimi yapısı)",
      golden ? '50-day EMA is above the 200-day EMA (golden-cross regime)' : '50-day EMA is below the 200-day EMA (death-cross regime)',
    );
  }

  if (i >= 5 && f.ema20[i - 5] !== null) {
    const slope = ema20 / f.ema20[i - 5] - 1;
    trendParts.push(clamp(slope / atrPct));
  }

  const adx = f.adx[i];
  const adxFactor = adx === null ? 0.75 : clamp(0.4 + adx / 40, 0.4, 1.2);
  const trend = clamp((trendParts.reduce((a, b) => a + b, 0) / trendParts.length) * adxFactor);
  if (adx !== null) {
    note(
      adx >= 25 ? 'neutral' : 'neutral',
      `ADX ${adx.toFixed(1)}: ${adx >= 25 ? 'trend güçlü, trend sinyallerine daha çok ağırlık verildi' : 'trend zayıf, sinyaller temkinli değerlendirildi'}`,
      `ADX ${adx.toFixed(1)}: ${adx >= 25 ? 'strong trend, trend signals weighted up' : 'weak trend, signals treated cautiously'}`,
    );
  }

  // ---- Momentum ----
  const momParts = [];
  const rsi = f.rsi[i];
  if (rsi !== null) {
    let m = clamp((rsi - 50) / 20);
    if (rsi > 75) m -= (rsi - 75) / 10;
    if (rsi < 25) m += (25 - rsi) / 10;
    momParts.push(clamp(m));
    const zone =
      rsi > 70
        ? ['aşırı alım', 'overbought', 'negative']
        : rsi < 30
          ? ['aşırı satım', 'oversold', 'positive']
          : rsi >= 50
            ? ['pozitif bölge', 'bullish zone', 'positive']
            : ['negatif bölge', 'bearish zone', 'negative'];
    note(zone[2], `RSI(14) ${rsi.toFixed(1)} – ${zone[0]}`, `RSI(14) ${rsi.toFixed(1)} – ${zone[1]}`);
  }
  const hist = f.macd.histogram[i];
  if (hist !== null) {
    momParts.push(clamp(hist / (0.25 * atr)));
    note(
      hist >= 0 ? 'positive' : 'negative',
      `MACD histogramı ${hist >= 0 ? 'pozitif (yukarı ivme)' : 'negatif (aşağı ivme)'}`,
      `MACD histogram is ${hist >= 0 ? 'positive (upward momentum)' : 'negative (downward momentum)'}`,
    );
  }
  const roc = f.roc20[i];
  if (roc !== null) {
    momParts.push(clamp(roc / 100 / (atrPct * Math.sqrt(20))));
    note(roc >= 0 ? 'positive' : 'negative', `Son 20 işlem gününde getiri %${roc.toFixed(1)}`, `20-bar return ${roc.toFixed(1)}%`);
  }
  const momentum = momParts.length ? momParts.reduce((a, b) => a + b, 0) / momParts.length : 0;

  // ---- Mean reversion ----
  let meanReversion = 0;
  const up = f.bb.upper[i];
  const lo = f.bb.lower[i];
  if (up !== null && up > lo) {
    const pb = (price - lo) / (up - lo);
    meanReversion = clamp((0.5 - pb) * 1.2);
    if (pb > 1)
      note('negative', 'Fiyat üst Bollinger bandının dışında (aşırı uzama)', 'Price is above the upper Bollinger band (stretched)');
    else if (pb < 0)
      note(
        'positive',
        'Fiyat alt Bollinger bandının altında (tepki potansiyeli)',
        'Price is below the lower Bollinger band (rebound potential)',
      );
  }
  const mrWeight = adx !== null && adx >= 25 ? 0.1 : 0.25;

  const wTrend = 0.45;
  const wMom = 0.35;
  let score = (100 * (wTrend * trend + wMom * momentum + mrWeight * meanReversion)) / (wTrend + wMom + mrWeight);

  // ---- Volume confirmation ----
  if (f.volSma && f.volSma[i] > 0) {
    const ratio = f.volumes[i] / f.volSma[i];
    if (ratio > 1.5 && Math.abs(score) > 15) {
      score *= 1.1;
      note(
        score > 0 ? 'positive' : 'negative',
        `Hacim 20 günlük ortalamanın ${ratio.toFixed(1)} katı (hareket teyidi)`,
        `Volume is ${ratio.toFixed(1)}× its 20-day average (confirms the move)`,
      );
    }
  }

  note(
    'neutral',
    `Günlük oynaklık (ATR) fiyatın %${(atrPct * 100).toFixed(2)}'si`,
    `Daily volatility (ATR) is ${(atrPct * 100).toFixed(2)}% of price`,
  );

  return {
    score: Math.round(clamp(score, -100, 100)),
    components: { trend: round2(trend), momentum: round2(momentum), meanReversion: round2(meanReversion) },
    reasons,
    atr,
    atrPct,
    price,
    adx,
    rsi,
  };
}

const round2 = (v) => Math.round(v * 100) / 100;

function confidenceFor(s) {
  const parts = Object.values(s.components).filter((v) => Math.abs(v) > 0.05);
  const agreeing = parts.filter((v) => Math.sign(v) === Math.sign(s.score)).length;
  const agreement = parts.length ? agreeing / parts.length : 0;
  return Math.round(Math.min(100, Math.abs(s.score) * 0.8 + agreement * 25));
}

/**
 * Latest signal for a candle series.
 */
export function generateSignal(candles, params = DEFAULT_PARAMS) {
  if (!candles || candles.length < WARMUP_BARS + 1) return null;
  const f = computeFeatures(candles);
  const i = candles.length - 1;
  const s = scoreAt(f, i, { withReasons: true });
  if (!s) return null;

  const action = s.score >= params.entryScore ? 'BUY' : s.score <= -params.entryScore ? 'SELL' : 'HOLD';
  const stop = s.price - params.stopAtr * s.atr;
  const target = params.targetAtr > 0 ? s.price + params.targetAtr * s.atr : null;
  const prev = scoreAt(f, i - 1);

  return {
    action,
    score: s.score,
    previousScore: prev ? prev.score : null,
    confidence: confidenceFor(s),
    price: s.price,
    atr: s.atr,
    atrPercent: round2(s.atrPct * 100),
    rsi: s.rsi !== null ? round2(s.rsi) : null,
    adx: s.adx !== null ? round2(s.adx) : null,
    plan: {
      stop,
      target,
      riskReward: target ? round2(params.targetAtr / params.stopAtr) : null,
      // Example sizing for a 100,000-unit account with the configured risk.
      exampleShares: positionSize({ equity: 100_000, price: s.price, atr: s.atr, params }),
    },
    components: s.components,
    reasons: s.reasons,
    asOf: candles[i].time,
    bars: candles.length,
  };
}

/**
 * Risk-based position size: lose at most riskPerTradePct of equity at the initial stop,
 * and never put more than maxPositionPct of equity in one asset.
 */
export function positionSize({ equity, price, atr, params, wholeShares = false }) {
  if (!(equity > 0) || !(price > 0) || !(atr > 0)) return 0;
  const riskAmount = equity * (params.riskPerTradePct / 100);
  const byRisk = riskAmount / (params.stopAtr * atr);
  const byCap = (equity * (params.maxPositionPct / 100)) / price;
  const raw = Math.max(0, Math.min(byRisk, byCap));
  return wholeShares ? Math.floor(raw) : Math.floor(raw * 10_000) / 10_000;
}
