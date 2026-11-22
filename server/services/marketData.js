/**
 * Unified quote / candle access for every asset type.
 * Unknown values are returned as null - the UI shows "-" instead of an invented number.
 */
import { NotFoundError, priceDecimals, round } from '../lib/http.js';
import { resolveAsset, tefasCode } from './assets.js';
import { candlesFromChart, getYahooChart } from './yahoo.js';
import { getTefasCandles, getTefasQuote, isTefasFundCode } from './tefas.js';

const TROY_OUNCE_GRAMS = 31.1035;

const MACRO_LABELS = {
  FOREX: { exchange: 'FOREX', sector: 'Döviz & Kurlar' },
  COMMODITY: { exchange: 'EMTİA', sector: 'Emtia & Madenler' },
  DERIVED: { exchange: 'SERBEST PİYASA', sector: 'Emtia & Madenler' },
  CRYPTO: { exchange: 'KRİPTO (7/24)', sector: 'Kripto Varlıklar' },
  RATE: { exchange: 'TAHVİL & ENDEKS', sector: 'Tahvil & Faiz' },
  INDEX: { exchange: 'ENDEKS', sector: 'Piyasa Endeksleri' },
};

function describe(asset, yahooMeta = {}) {
  const db = asset.meta || {};
  const labels = MACRO_LABELS[asset.kind];
  const name = db.trName || db.shortName || db.name || yahooMeta.shortName || yahooMeta.longName || asset.symbol;
  return {
    symbol: asset.symbol,
    shortName: name,
    longName: db.name || yahooMeta.longName || yahooMeta.shortName || asset.symbol,
    trName: name,
    assetType: asset.assetType,
    category: db.category || (asset.kind === 'ETF' ? 'ETF' : labels ? asset.kind : undefined),
    unit: db.unit,
    descriptionTr: db.descriptionTr,
    exchange:
      db.exchange ||
      labels?.exchange ||
      yahooMeta.fullExchangeName ||
      yahooMeta.exchangeName ||
      (asset.symbol.endsWith('.IS') ? 'BIST' : 'GLOBAL'),
    sector: db.sector || labels?.sector || (asset.symbol.endsWith('.IS') ? 'BIST Şirketleri' : 'Global Şirketler'),
    subSector: db.subSector || db.descriptionTr || null,
    manager: db.manager || null,
    fee: db.fee || null,
    // Static reference value from the local database (approximate, not live).
    marketCap: Number.isFinite(db.marketCap) ? db.marketCap : null,
    marketCapApprox: Number.isFinite(db.marketCap) ? true : undefined,
  };
}

async function yahooQuote(asset) {
  const chart = await getYahooChart(asset.symbol, '1d', '5m');
  const meta = chart.meta;
  const candles = candlesFromChart(chart);
  const lastClose = candles.length ? candles[candles.length - 1].close : null;
  const price = Number.isFinite(meta.regularMarketPrice) ? meta.regularMarketPrice : lastClose;
  if (!Number.isFinite(price)) throw new NotFoundError(`No price for ${asset.symbol}`);

  let prevClose = [meta.previousClose, meta.chartPreviousClose].find((v) => Number.isFinite(v) && v > 0) ?? null;
  if (asset.kind === 'CRYPTO') {
    // Yahoo's intraday previousClose for 24/7 assets is not the prior day's close; use the daily bars.
    try {
      const daily = candlesFromChart(await getYahooChart(asset.symbol, '5d', '1d'));
      if (daily.length >= 2) prevClose = daily[daily.length - 2].close;
    } catch {
      // keep the intraday value
    }
  }
  const change = prevClose ? price - prevClose : null;
  const dec = priceDecimals(price, { isForex: asset.kind === 'FOREX' });
  const dayHigh = Number.isFinite(meta.regularMarketDayHigh)
    ? meta.regularMarketDayHigh
    : candles.length
      ? Math.max(...candles.map((c) => c.high))
      : null;
  const dayLow = Number.isFinite(meta.regularMarketDayLow)
    ? meta.regularMarketDayLow
    : candles.length
      ? Math.min(...candles.map((c) => c.low))
      : null;

  return {
    ...describe(asset, meta),
    currency: meta.currency || asset.currency,
    price: round(price, dec),
    change: round(change, dec),
    changePercent: prevClose ? round((change / prevClose) * 100, 2) : null,
    previousClose: round(prevClose, dec),
    dayHigh: round(dayHigh, dec),
    dayLow: round(dayLow, dec),
    fiftyTwoWeekHigh: round(meta.fiftyTwoWeekHigh, dec),
    fiftyTwoWeekLow: round(meta.fiftyTwoWeekLow, dec),
    volume: asset.kind !== 'FOREX' && Number.isFinite(meta.regularMarketVolume) ? meta.regularMarketVolume : null,
    pricingType: 'REALTIME',
    dataSource: 'yahoo',
    timestamp: meta.regularMarketTime ? meta.regularMarketTime * 1000 : Date.now(),
  };
}

/**
 * As-of join: for each metal bar take the latest USD/TRY bar at or before it
 * (or the first one after, if the FX series starts later).
 */
function joinWithFx(metalCandles, fxCandles) {
  if (fxCandles.length === 0) return [];
  const out = [];
  let j = 0;
  for (const c of metalCandles) {
    while (j + 1 < fxCandles.length && fxCandles[j + 1].time <= c.time) j++;
    const rate = fxCandles[j].close;
    const k = rate / TROY_OUNCE_GRAMS;
    out.push({ time: c.time, open: c.open * k, high: c.high * k, low: c.low * k, close: c.close * k, volume: null });
  }
  return out;
}

async function gramCandles(asset, range, interval) {
  const metal = asset.symbol === 'GRAM_ALTIN' ? 'GC=F' : 'SI=F';
  const [m, fx] = await Promise.all([getYahooChart(metal, range, interval), getYahooChart('USDTRY=X', range, interval)]);
  return { metalChart: m, fxChart: fx, candles: joinWithFx(candlesFromChart(m), candlesFromChart(fx)) };
}

async function gramQuote(asset) {
  const { metalChart, fxChart, candles } = await gramCandles(asset, '1d', '5m');
  const mm = metalChart.meta;
  const fm = fxChart.meta;
  const price = (mm.regularMarketPrice / TROY_OUNCE_GRAMS) * fm.regularMarketPrice;
  const mPrev = mm.chartPreviousClose ?? mm.previousClose;
  const fPrev = fm.chartPreviousClose ?? fm.previousClose;
  const prevClose = Number.isFinite(mPrev) && Number.isFinite(fPrev) ? (mPrev / TROY_OUNCE_GRAMS) * fPrev : null;
  if (!Number.isFinite(price)) throw new NotFoundError(`No price for ${asset.symbol}`);

  let yearHigh = null;
  let yearLow = null;
  try {
    const year = await gramCandles(asset, '1y', '1d');
    if (year.candles.length) {
      yearHigh = Math.max(...year.candles.map((c) => c.high), price);
      yearLow = Math.min(...year.candles.map((c) => c.low), price);
    }
  } catch {
    // 52-week range stays unknown
  }

  const change = prevClose ? price - prevClose : null;
  return {
    ...describe(asset),
    currency: 'TRY',
    price: round(price, 2),
    change: round(change, 2),
    changePercent: prevClose ? round((change / prevClose) * 100, 2) : null,
    previousClose: round(prevClose, 2),
    dayHigh: candles.length ? round(Math.max(...candles.map((c) => c.high)), 2) : null,
    dayLow: candles.length ? round(Math.min(...candles.map((c) => c.low)), 2) : null,
    fiftyTwoWeekHigh: round(yearHigh, 2),
    fiftyTwoWeekLow: round(yearLow, 2),
    volume: null,
    pricingType: 'REALTIME',
    dataSource: 'derived',
    derivedFrom: [asset.symbol === 'GRAM_ALTIN' ? 'GC=F' : 'SI=F', 'USDTRY=X'],
    timestamp: (mm.regularMarketTime ?? Math.floor(Date.now() / 1000)) * 1000,
  };
}

async function withTefasFallback(asset, yahooFn, tefasFn) {
  try {
    return await yahooFn();
  } catch (err) {
    if (err instanceof NotFoundError && (await isTefasFundCode(asset.symbol))) return tefasFn(asset.symbol);
    throw err;
  }
}

/**
 * @param {string} raw
 * @param {{ hint?: string }} [opts]
 */
export async function getQuote(raw, { hint } = {}) {
  const asset = resolveAsset(raw, { hint });
  if (!asset) throw new NotFoundError(`Geçersiz sembol: ${raw}`, 'invalidSymbol', { symbol: raw });
  try {
    if (asset.source === 'tefas') return await getTefasQuote(tefasCode(asset.symbol));
    if (asset.source === 'derived') return await gramQuote(asset);
    if (asset.source === 'auto')
      return await withTefasFallback(
        asset,
        () => yahooQuote(asset),
        (code) => getTefasQuote(code),
      );
    return await yahooQuote(asset);
  } catch (err) {
    if (err instanceof NotFoundError)
      throw new NotFoundError(`Varlık bulunamadı: ${asset.symbol}`, 'assetNotFound', { symbol: asset.symbol });
    throw err;
  }
}

function decimalsFor(asset, candles) {
  if (asset.kind === 'TEFAS') return 6;
  const ref = candles.length ? candles[candles.length - 1].close : NaN;
  return priceDecimals(ref, { isForex: asset.kind === 'FOREX' });
}

function roundCandles(candles, dec) {
  return candles.map((c) => ({
    time: c.time,
    open: round(c.open, dec),
    high: round(c.high, dec),
    low: round(c.low, dec),
    close: round(c.close, dec),
    volume: c.volume,
  }));
}

/**
 * @returns {Promise<{symbol, currency, assetType, pricingType, dataSource, previousClose, candles}>}
 */
export async function getCandles(raw, range = '1mo', interval = '1d', { hint } = {}) {
  const asset = resolveAsset(raw, { hint });
  if (!asset) throw new NotFoundError(`Geçersiz sembol: ${raw}`, 'invalidSymbol', { symbol: raw });

  const fromTefas = async (code) => {
    const candles = await getTefasCandles(code, range);
    return {
      symbol: `${code}.IS`,
      currency: 'TRY',
      assetType: 'fund',
      pricingType: 'DAILY_NAV',
      dataSource: 'tefas',
      previousClose: candles.length > 1 ? candles[candles.length - 2].close : null,
      candles: roundCandles(candles, 6),
    };
  };

  if (asset.source === 'tefas') return fromTefas(tefasCode(asset.symbol));

  if (asset.source === 'derived') {
    const { metalChart, fxChart, candles } = await gramCandles(asset, range, interval);
    const mPrev = metalChart.meta.chartPreviousClose;
    const fPrev = fxChart.meta.chartPreviousClose;
    return {
      symbol: asset.symbol,
      currency: 'TRY',
      assetType: asset.assetType,
      pricingType: 'REALTIME',
      dataSource: 'derived',
      previousClose: Number.isFinite(mPrev) && Number.isFinite(fPrev) ? round((mPrev / TROY_OUNCE_GRAMS) * fPrev, 2) : null,
      candles: roundCandles(candles, 2),
    };
  }

  const fromYahoo = async () => {
    const chart = await getYahooChart(asset.symbol, range, interval);
    const candles = candlesFromChart(chart);
    return {
      symbol: asset.symbol,
      currency: chart.meta.currency || asset.currency,
      assetType: asset.assetType,
      pricingType: 'REALTIME',
      dataSource: 'yahoo',
      previousClose: chart.meta.chartPreviousClose ?? chart.meta.previousClose ?? null,
      candles: roundCandles(candles, decimalsFor(asset, candles)),
    };
  };

  if (asset.source === 'auto') return withTefasFallback(asset, fromYahoo, fromTefas);
  return fromYahoo();
}

export { resolveAsset };
