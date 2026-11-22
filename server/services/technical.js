/**
 * Technical indicators (series form) and the rule-based technical summary.
 *
 * Every *Series function is causal: value[i] only uses data up to and including bar i,
 * so the same arrays can be reused by the backtester without look-ahead bias.
 */
import { priceDecimals, round } from '../lib/http.js';

export function smaSeries(values, period) {
  const out = new Array(values.length).fill(null);
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function emaSeries(values, period) {
  const out = new Array(values.length).fill(null);
  if (values.length < period) return out;
  const k = 2 / (period + 1);
  let ema = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = ema;
  for (let i = period; i < values.length; i++) {
    ema = values[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

function rsiFrom(avgGain, avgLoss) {
  if (avgGain === 0 && avgLoss === 0) return 50; // perfectly flat series
  if (avgLoss === 0) return 100;
  return 100 - 100 / (1 + avgGain / avgLoss);
}

export function rsiSeries(closes, period = 14) {
  const out = new Array(closes.length).fill(null);
  if (closes.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d > 0) gain += d;
    else loss -= d;
  }
  let avgGain = gain / period;
  let avgLoss = loss / period;
  out[period] = rsiFrom(avgGain, avgLoss);
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    avgGain = (avgGain * (period - 1) + Math.max(d, 0)) / period;
    avgLoss = (avgLoss * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = rsiFrom(avgGain, avgLoss);
  }
  return out;
}

export function macdSeries(closes, fast = 12, slow = 26, signalPeriod = 9) {
  const f = emaSeries(closes, fast);
  const s = emaSeries(closes, slow);
  const macd = closes.map((_, i) => (f[i] !== null && s[i] !== null ? f[i] - s[i] : null));
  const signal = new Array(closes.length).fill(null);
  const first = macd.findIndex((v) => v !== null);
  if (first >= 0) {
    emaSeries(macd.slice(first), signalPeriod).forEach((v, j) => {
      signal[first + j] = v;
    });
  }
  const histogram = macd.map((v, i) => (v !== null && signal[i] !== null ? v - signal[i] : null));
  return { macd, signal, histogram };
}

export function bollingerSeries(closes, period = 20, multiplier = 2) {
  const middle = smaSeries(closes, period);
  const upper = new Array(closes.length).fill(null);
  const lower = new Array(closes.length).fill(null);
  for (let i = period - 1; i < closes.length; i++) {
    const m = middle[i];
    let variance = 0;
    for (let j = i - period + 1; j <= i; j++) variance += (closes[j] - m) ** 2;
    const sd = Math.sqrt(variance / period);
    upper[i] = m + multiplier * sd;
    lower[i] = m - multiplier * sd;
  }
  return { upper, middle, lower };
}

function trueRanges(highs, lows, closes) {
  return closes.map((_, i) => {
    if (i === 0) return highs[0] - lows[0];
    return Math.max(highs[i] - lows[i], Math.abs(highs[i] - closes[i - 1]), Math.abs(lows[i] - closes[i - 1]));
  });
}

export function atrSeries(highs, lows, closes, period = 14) {
  const out = new Array(closes.length).fill(null);
  if (closes.length < period) return out;
  const tr = trueRanges(highs, lows, closes);
  let atr = tr.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = atr;
  for (let i = period; i < closes.length; i++) {
    atr = (atr * (period - 1) + tr[i]) / period;
    out[i] = atr;
  }
  return out;
}

export function stochasticSeries(highs, lows, closes, period = 14, smooth = 3) {
  const k = new Array(closes.length).fill(null);
  for (let i = period - 1; i < closes.length; i++) {
    let hh = -Infinity;
    let ll = Infinity;
    for (let j = i - period + 1; j <= i; j++) {
      hh = Math.max(hh, highs[j]);
      ll = Math.min(ll, lows[j]);
    }
    k[i] = hh === ll ? 50 : ((closes[i] - ll) / (hh - ll)) * 100;
  }
  const d = new Array(closes.length).fill(null);
  for (let i = period - 1 + smooth - 1; i < closes.length; i++) {
    let sum = 0;
    for (let j = i - smooth + 1; j <= i; j++) sum += k[j];
    d[i] = sum / smooth;
  }
  return { k, d };
}

export function adxSeries(highs, lows, closes, period = 14) {
  const n = closes.length;
  const adx = new Array(n).fill(null);
  const plusDI = new Array(n).fill(null);
  const minusDI = new Array(n).fill(null);
  if (n <= period * 2) return { adx, plusDI, minusDI };

  const tr = trueRanges(highs, lows, closes);
  const pdm = new Array(n).fill(0);
  const mdm = new Array(n).fill(0);
  for (let i = 1; i < n; i++) {
    const up = highs[i] - highs[i - 1];
    const down = lows[i - 1] - lows[i];
    pdm[i] = up > down && up > 0 ? up : 0;
    mdm[i] = down > up && down > 0 ? down : 0;
  }
  let sTr = 0;
  let sP = 0;
  let sM = 0;
  for (let i = 1; i <= period; i++) {
    sTr += tr[i];
    sP += pdm[i];
    sM += mdm[i];
  }
  const dx = new Array(n).fill(null);
  for (let i = period; i < n; i++) {
    if (i > period) {
      sTr = sTr - sTr / period + tr[i];
      sP = sP - sP / period + pdm[i];
      sM = sM - sM / period + mdm[i];
    }
    const p = sTr > 0 ? (100 * sP) / sTr : 0;
    const m = sTr > 0 ? (100 * sM) / sTr : 0;
    plusDI[i] = p;
    minusDI[i] = m;
    dx[i] = p + m > 0 ? (100 * Math.abs(p - m)) / (p + m) : 0;
  }
  let first = 0;
  for (let i = period; i < period * 2; i++) first += dx[i];
  adx[period * 2 - 1] = first / period;
  for (let i = period * 2; i < n; i++) adx[i] = (adx[i - 1] * (period - 1) + dx[i]) / period;
  return { adx, plusDI, minusDI };
}

export function rocSeries(closes, period) {
  return closes.map((c, i) => (i >= period && closes[i - period] > 0 ? (c / closes[i - period] - 1) * 100 : null));
}

export const last = (arr) => (arr.length ? arr[arr.length - 1] : null);

export function pivotPoints(high, low, close) {
  const p = (high + low + close) / 3;
  return {
    pivot: p,
    r1: 2 * p - low,
    s1: 2 * p - high,
    r2: p + (high - low),
    s2: p - (high - low),
    r3: high + 2 * (p - low),
    s3: low - 2 * (high - p),
  };
}

/** Rating bands shared with the client gauge (0-100 score). */
export function ratingForScore(score) {
  if (score >= 80) return { rating: 'GÜÇLÜ AL', ratingEn: 'STRONG BUY' };
  if (score >= 60) return { rating: 'AL', ratingEn: 'BUY' };
  if (score > 40) return { rating: 'NÖTR', ratingEn: 'NEUTRAL' };
  if (score > 20) return { rating: 'SAT', ratingEn: 'SELL' };
  return { rating: 'GÜÇLÜ SAT', ratingEn: 'STRONG SELL' };
}

/**
 * Rule-based technical summary for the asset page gauge.
 * @param {{time:number, open:number, high:number, low:number, close:number}[]} candles daily candles, oldest first
 * @param {{ symbol: string, name?: string, isFund?: boolean }} info
 */
export function analyzeTechnicals(candles, info) {
  if (!candles || candles.length < 30) return null;
  const closes = candles.map((c) => c.close);
  const highs = candles.map((c) => c.high);
  const lows = candles.map((c) => c.low);
  const price = last(closes);
  const dec = priceDecimals(price, { isFund: info.isFund });
  const r = (v) => round(v, dec);

  const rsi = last(rsiSeries(closes));
  const macd = macdSeries(closes);
  const stoch = stochasticSeries(highs, lows, closes);
  const bb = bollingerSeries(closes);
  const atr = last(atrSeries(highs, lows, closes));
  const adx = last(adxSeries(highs, lows, closes).adx);

  // --- Oscillators -----------------------------------------------------------
  let oscBuy = 0;
  let oscSell = 0;
  let oscNeutral = 0;
  const vote = (dir) => (dir > 0 ? oscBuy++ : dir < 0 ? oscSell++ : oscNeutral++);

  let rsiSignal = 'NÖTR';
  if (rsi === null) vote(0);
  else if (rsi < 30) {
    rsiSignal = 'AŞIRI SATIM';
    vote(1);
  } else if (rsi > 70) {
    rsiSignal = 'AŞIRI ALIM';
    vote(-1);
  } else if (rsi >= 55) {
    rsiSignal = 'POZİTİF';
    vote(1);
  } else if (rsi <= 45) {
    rsiSignal = 'NEGATİF';
    vote(-1);
  } else vote(0);

  const hist = last(macd.histogram);
  const histRel = hist !== null && price > 0 ? hist / price : 0;
  let macdSignal = 'NÖTR';
  if (histRel > 0.0005) {
    macdSignal = 'AL';
    vote(1);
  } else if (histRel < -0.0005) {
    macdSignal = 'SAT';
    vote(-1);
  } else vote(0);

  const k = last(stoch.k);
  const d = last(stoch.d);
  let stochSignal = 'NÖTR';
  if (k === null) vote(0);
  else if (k < 20) {
    stochSignal = 'AŞIRI SATIM';
    vote(1);
  } else if (k > 80) {
    stochSignal = 'AŞIRI ALIM';
    vote(-1);
  } else if (d !== null && k > d && k >= 50) {
    stochSignal = 'POZİTİF';
    vote(1);
  } else if (d !== null && k < d && k <= 50) {
    stochSignal = 'NEGATİF';
    vote(-1);
  } else vote(0);

  const upper = last(bb.upper);
  const lower = last(bb.lower);
  const middle = last(bb.middle);
  const percentB = upper !== null && upper !== lower ? (price - lower) / (upper - lower) : 0.5;
  if (percentB > 1) vote(-1);
  else if (percentB < 0) vote(1);
  else vote(0);

  // --- Moving averages ------------------------------------------------------
  const maDefs = [
    ['EMA (9)', emaSeries(closes, 9)],
    ['EMA (20)', emaSeries(closes, 20)],
    ['EMA (50)', emaSeries(closes, 50)],
    ['EMA (200)', emaSeries(closes, 200)],
    ['SMA (20)', smaSeries(closes, 20)],
    ['SMA (50)', smaSeries(closes, 50)],
    ['SMA (200)', smaSeries(closes, 200)],
  ];
  let maBuy = 0;
  let maSell = 0;
  let maNeutral = 0;
  const maList = maDefs.map(([name, series]) => {
    const value = last(series);
    if (value === null) return { name, value: null, signal: 'N/A' };
    const diff = ((price - value) / value) * 100;
    let signal = 'NÖTR';
    if (diff > 0.25) {
      signal = 'AL';
      maBuy++;
    } else if (diff < -0.25) {
      signal = 'SAT';
      maSell++;
    } else maNeutral++;
    return { name, value: r(value), signal, diffPercent: round(diff, 2) };
  });

  const oscTotal = oscBuy + oscSell + oscNeutral;
  const maTotal = maBuy + maSell + maNeutral;
  const oscIndex = oscTotal ? (oscBuy - oscSell) / oscTotal : 0;
  const maIndex = maTotal ? (maBuy - maSell) / maTotal : 0;
  const score = Math.max(0, Math.min(100, Math.round(50 + oscIndex * 25 + maIndex * 25)));
  const { rating, ratingEn } = ratingForScore(score);

  // --- Pivots from the last completed bar (today's bar may still be forming) ---
  const ref = candles.length >= 2 ? candles[candles.length - 2] : candles[candles.length - 1];
  const flat = ref.high === ref.low;
  const pv = flat ? null : pivotPoints(ref.high, ref.low, ref.close);

  // --- Outlook ---------------------------------------------------------------
  const ema50 = last(maDefs[2][1]);
  const ema200 = last(maDefs[3][1]);
  const sma200 = last(maDefs[6][1]);
  const trendBase = sma200 ?? ema50;
  const trend = trendBase === null ? 'SIDEWAYS' : price > trendBase * 1.01 ? 'UP' : price < trendBase * 0.99 ? 'DOWN' : 'SIDEWAYS';
  const stopDistance = atr ? 2 * atr : price * 0.04;
  const targetDistance = atr ? 3 * atr : price * 0.06;
  const stopLoss = price - stopDistance;
  const target = price + targetDistance;

  const trendTr = { UP: 'yükseliş trendi', DOWN: 'düşüş trendi', SIDEWAYS: 'yatay seyir' }[trend];
  const trendEn = { UP: 'an uptrend', DOWN: 'a downtrend', SIDEWAYS: 'a sideways range' }[trend];
  const name = info.name || info.symbol;
  const textTr = [
    `${name} için göstergelerin bileşik skoru ${score}/100 (${rating}).`,
    `Fiyat ${trendBase === null ? 'kısa geçmiş nedeniyle trend ölçülemiyor' : `${sma200 !== null ? '200' : '50'} günlük ortalamaya göre ${trendTr} içinde`}.`,
    rsi !== null ? `RSI(14) ${round(rsi, 1)}${rsi > 70 ? ', aşırı alım bölgesinde' : rsi < 30 ? ', aşırı satım bölgesinde' : ''}.` : '',
    adx !== null ? `ADX ${round(adx, 1)}: trend gücü ${adx >= 25 ? 'belirgin' : 'zayıf'}.` : '',
    `ATR tabanlı örnek plan: zarar-kes ${r(stopLoss)}, hedef ${r(target)} (risk/ödül 1:${round(targetDistance / stopDistance, 2)}).`,
  ]
    .filter(Boolean)
    .join(' ');
  const textEn = [
    `Composite indicator score for ${name} is ${score}/100 (${ratingEn}).`,
    trendBase === null
      ? 'History is too short to measure the trend.'
      : `Price is in ${trendEn} relative to its ${sma200 !== null ? '200' : '50'}-day average.`,
    rsi !== null ? `RSI(14) is ${round(rsi, 1)}${rsi > 70 ? ' (overbought)' : rsi < 30 ? ' (oversold)' : ''}.` : '',
    adx !== null ? `ADX ${round(adx, 1)}: trend strength is ${adx >= 25 ? 'meaningful' : 'weak'}.` : '',
    `ATR-based example plan: stop ${r(stopLoss)}, target ${r(target)} (risk/reward 1:${round(targetDistance / stopDistance, 2)}).`,
  ]
    .filter(Boolean)
    .join(' ');

  return {
    score,
    rating,
    ratingEn,
    currentPrice: r(price),
    indicators: {
      rsi: { value: round(rsi, 2), signal: rsiSignal },
      macd: {
        macd: round(last(macd.macd), dec + 2),
        signalLine: round(last(macd.signal), dec + 2),
        histogram: round(hist, dec + 2),
        signal: macdSignal,
      },
      stochastic: { k: round(k, 2), d: round(d, 2), signal: stochSignal },
      bollingerBands: {
        upper: r(upper),
        middle: r(middle),
        lower: r(lower),
        bandwidth: middle ? round(((upper - lower) / middle) * 100, 2) : null,
        percentB: round(percentB, 2),
      },
      atr: r(atr),
      adx: round(adx, 2),
    },
    movingAverages: { summary: { buy: maBuy, sell: maSell, neutral: maNeutral }, list: maList },
    oscillators: { summary: { buy: oscBuy, sell: oscSell, neutral: oscNeutral } },
    pivots: pv && Object.fromEntries(Object.entries(pv).map(([key, v]) => [key, r(v)])),
    outlook: {
      trend,
      isGoldenCross: ema50 !== null && ema200 !== null ? ema50 > ema200 : null,
      target: r(target),
      stopLoss: r(stopLoss),
      riskReward: round(targetDistance / stopDistance, 2),
      textTr,
      textEn,
    },
  };
}
