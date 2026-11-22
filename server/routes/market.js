/**
 * Market data REST endpoints. Every response is `{ success, data, ... }`.
 * Items whose upstream fetch fails are left out (and listed in `missing`) instead of
 * being replaced with generated numbers.
 */
import { Router } from 'express';
import { STOCKS_DATABASE, MARKET_INDICES, MACRO_ASSETS } from '../data/stockDatabase.js';
import { BIST_ETFS, TEFAS_FEATURED_CODES } from '../data/tefasFunds.js';
import { appError, HttpError, mapSettled } from '../lib/http.js';
import { isValidSymbol, resolveAsset, searchableEntries } from '../services/assets.js';
import { getCandles, getQuote } from '../services/marketData.js';
import { getNews } from '../services/news.js';
import { getTefasReturnsTable, tefasListingFromTable } from '../services/tefas.js';
import { analyzeTechnicals } from '../services/technical.js';
import { VALID_INTERVALS, VALID_RANGES, yahooSearch } from '../services/yahoo.js';

export const marketRouter = Router();

const asyncRoute = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function symbolParam(req) {
  const raw = decodeURIComponent(req.params.symbol || '');
  if (!isValidSymbol(raw)) throw appError(400, 'invalidSymbol', { symbol: raw });
  return raw.toUpperCase();
}

const HINTS = ['stock', 'fund', 'commodity', 'forex', 'crypto', 'index'];
function hintParam(req) {
  const t = String(req.query.type || '').toLowerCase();
  return HINTS.includes(t) ? t : undefined;
}

async function quotesFor(symbols) {
  const missing = [];
  const data = await mapSettled(symbols, async (sym) => {
    try {
      return await getQuote(sym);
    } catch {
      missing.push(sym);
      return null;
    }
  });
  return { data, missing };
}

// 1. Ribbon -----------------------------------------------------------------
marketRouter.get(
  '/market-overview',
  asyncRoute(async (_req, res) => {
    const { data, missing } = await quotesFor(MARKET_INDICES.map((i) => i.symbol));
    const bySymbol = new Map(data.map((q) => [q.symbol, q]));
    const items = MARKET_INDICES.filter((i) => bySymbol.has(i.symbol)).map((i) => ({
      ...bySymbol.get(i.symbol),
      market: i.market,
      displayName: i.shortName,
    }));
    res.json({ success: true, data: items, missing });
  }),
);

// 2. Macro hub ---------------------------------------------------------------
marketRouter.get(
  '/macro',
  asyncRoute(async (_req, res) => {
    const { data, missing } = await quotesFor(MACRO_ASSETS.map((a) => a.symbol));
    const bySymbol = new Map(data.map((q) => [q.symbol, q]));
    const assets = MACRO_ASSETS.filter((a) => bySymbol.has(a.symbol)).map((a) => ({
      ...bySymbol.get(a.symbol),
      name: a.name,
      displayName: a.shortName,
      category: a.category,
      unit: a.unit,
      descriptionTr: a.descriptionTr,
      isHero: a.isHero,
    }));
    const price = (sym) => bySymbol.get(sym)?.price ?? null;
    const usdTry = price('USDTRY=X');
    const converterRates = {
      TRY: 1,
      USD: usdTry,
      EUR: price('EURTRY=X'),
      GBP: price('GBPTRY=X'),
      GRAM_ALTIN: price('GRAM_ALTIN'),
      BTC: usdTry && price('BTC-USD') ? price('BTC-USD') * usdTry : null,
      ETH: usdTry && price('ETH-USD') ? price('ETH-USD') * usdTry : null,
    };
    res.json({
      success: true,
      timestamp: Date.now(),
      heroAssets: assets.filter((a) => a.isHero),
      categories: {
        FOREX: assets.filter((a) => a.category === 'FOREX'),
        COMMODITY: assets.filter((a) => a.category === 'COMMODITY'),
        CRYPTO: assets.filter((a) => a.category === 'CRYPTO'),
        BONDS: assets.filter((a) => a.category === 'BONDS'),
      },
      assets,
      converterRates,
      missing,
    });
  }),
);

// 3. Heatmap -------------------------------------------------------------------
async function featuredTefasQuotes() {
  const table = await getTefasReturnsTable().catch(() => new Map());
  const { data, missing } = await quotesFor(TEFAS_FEATURED_CODES.map((c) => `${c}.IS`));
  // Prefer the full listing info (returns) from the table for rows we could price.
  const rows = data.map((q) => {
    const listing = tefasListingFromTable(q.shortName, table.get(q.shortName));
    return listing ? { ...listing, ...q, returns: { ...listing.returns, ...q.returns } } : q;
  });
  return { data: rows, missing };
}

marketRouter.get(
  '/heatmap/:market',
  asyncRoute(async (req, res) => {
    const market = String(req.params.market || 'US').toUpperCase();
    let items;
    let missing;
    if (market === 'BIST' || market === 'US') {
      const list = market === 'BIST' ? STOCKS_DATABASE.BIST : STOCKS_DATABASE.US;
      ({ data: items, missing } = await quotesFor(list.map((s) => s.symbol)));
    } else if (market === 'FUNDS') {
      const etfs = await quotesFor([...STOCKS_DATABASE.FUNDS, ...BIST_ETFS].map((s) => s.symbol));
      const tefas = await featuredTefasQuotes();
      items = [...etfs.data, ...tefas.data];
      missing = [...etfs.missing, ...tefas.missing];
    } else {
      throw appError(400, 'invalidParam', { name: 'market', allowed: 'US | BIST | FUNDS' });
    }

    const stocks = items.map((q) => ({ ...q, id: q.symbol, name: q.longName }));
    const sectorsMap = new Map();
    for (const item of stocks) {
      const name = item.sector || 'Diğer';
      if (!sectorsMap.has(name)) sectorsMap.set(name, { name, totalMarketCap: 0, stocks: [] });
      const sector = sectorsMap.get(name);
      sector.stocks.push(item);
      sector.totalMarketCap += item.marketCap || 0;
    }
    const sectors = [...sectorsMap.values()].sort((a, b) => b.totalMarketCap - a.totalMarketCap || b.stocks.length - a.stocks.length);
    res.json({ success: true, market, totalStocks: stocks.length, sectors, stocks, missing });
  }),
);

// 4. Funds directory -------------------------------------------------------------
marketRouter.get(
  '/funds',
  asyncRoute(async (_req, res) => {
    const etfs = await quotesFor([...STOCKS_DATABASE.FUNDS, ...BIST_ETFS].map((s) => s.symbol));
    const tefas = await featuredTefasQuotes();
    const data = [...etfs.data, ...tefas.data].map((f) => ({ ...f, name: f.longName || f.name, nav: f.price }));
    res.json({ success: true, total: data.length, data, missing: [...etfs.missing, ...tefas.missing] });
  }),
);

// 5. Quote / chart / technicals ---------------------------------------------------
marketRouter.get(
  '/quote/:symbol',
  asyncRoute(async (req, res) => {
    const quote = await getQuote(symbolParam(req), { hint: hintParam(req) });
    res.json({ success: true, data: quote });
  }),
);

marketRouter.get(
  '/chart/:symbol',
  asyncRoute(async (req, res) => {
    const range = VALID_RANGES.includes(req.query.range) ? req.query.range : '1mo';
    const interval = VALID_INTERVALS.includes(req.query.interval) ? req.query.interval : '1d';
    const result = await getCandles(symbolParam(req), range, interval, { hint: hintParam(req) });
    const lastClose = result.candles.length ? result.candles[result.candles.length - 1].close : null;
    res.json({
      success: true,
      ...result,
      range,
      interval,
      candlesCount: result.candles.length,
      // kept for older clients
      meta: {
        symbol: result.symbol,
        currency: result.currency,
        chartPreviousClose: result.previousClose,
        previousClose: result.previousClose,
        regularMarketPrice: lastClose,
      },
    });
  }),
);

marketRouter.get(
  '/technical/:symbol',
  asyncRoute(async (req, res) => {
    const hint = hintParam(req);
    const symbol = symbolParam(req);
    const [chart, quote] = await Promise.all([getCandles(symbol, '1y', '1d', { hint }), getQuote(symbol, { hint }).catch(() => null)]);
    const analysis = analyzeTechnicals(chart.candles, {
      symbol: chart.symbol,
      name: quote?.trName || quote?.shortName,
      isFund: chart.pricingType === 'DAILY_NAV',
    });
    if (!analysis) throw appError(422, 'notEnoughHistoryTechnical');
    res.json({ success: true, symbol: chart.symbol, data: analysis });
  }),
);

// 6. Search -----------------------------------------------------------------------
function normalizeText(str) {
  return String(str || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9]/g, '');
}

const YAHOO_TYPE_TO_ASSET = {
  EQUITY: 'stock',
  ETF: 'fund',
  MUTUALFUND: 'fund',
  CRYPTOCURRENCY: 'crypto',
  CURRENCY: 'forex',
  INDEX: 'index',
  FUTURE: 'commodity',
};

marketRouter.get(
  '/search',
  asyncRoute(async (req, res) => {
    const raw = String(req.query.q || '')
      .trim()
      .slice(0, 60);
    if (!raw) return res.json({ success: true, data: [] });
    const qUpper = raw.toUpperCase();
    const qNorm = normalizeText(raw);
    if (!qNorm) return res.json({ success: true, data: [] });

    const scored = [];
    const push = (score, item) => scored.push({ score, item });

    for (const item of searchableEntries()) {
      const sym = item.symbol.toUpperCase();
      const clean = sym.replace('.IS', '');
      const names = [item.name, item.trName, item.shortName].map(normalizeText);
      let score = 0;
      if (clean === qUpper || sym === qUpper) score = 100;
      else if (clean.startsWith(qUpper)) score = 80;
      else if (normalizeText(clean).includes(qNorm)) score = 60;
      else if (names.some((n) => n.startsWith(qNorm))) score = 50;
      else if (names.some((n) => n.includes(qNorm))) score = 40;
      else if (normalizeText(item.sector).includes(qNorm) || normalizeText(item.manager).includes(qNorm)) score = 25;
      if (score > 0) {
        const asset = resolveAsset(item.symbol);
        push(score, {
          symbol: asset.symbol,
          name: item.trName || item.shortName || item.name,
          exchange: item.exchange || item.category || (item.market === 'TR' ? 'BIST' : 'GLOBAL'),
          sector: item.subSector || item.sector || item.category || '',
          type: asset.kind,
          assetType: asset.assetType,
        });
      }
    }

    // Every TEFAS investment fund (not just the featured ones).
    try {
      const table = await getTefasReturnsTable();
      for (const [code, info] of table) {
        let score = 0;
        if (code === qUpper) score = 95;
        else if (qNorm.length >= 3 && normalizeText(info.fonUnvan).includes(qNorm)) score = 30;
        if (score > 0) {
          push(score, {
            symbol: `${code}.IS`,
            name: info.fonUnvan,
            exchange: 'TEFAS',
            sector: info.fonTurAciklama,
            type: 'TEFAS',
            assetType: 'fund',
          });
        }
      }
    } catch {
      // TEFAS unavailable: local + Yahoo results still work
    }

    scored.sort((a, b) => b.score - a.score);
    let results = scored.map((s) => s.item);

    if (results.length < 6) {
      try {
        const y = await yahooSearch(raw, { quotesCount: 8 });
        for (const q of y.quotes || []) {
          if (!q.symbol || !isValidSymbol(q.symbol)) continue;
          results.push({
            symbol: q.symbol.toUpperCase(),
            name: q.longname || q.shortname || q.symbol,
            exchange: q.exchDisp || q.exchange || 'GLOBAL',
            sector: q.sector || q.industry || '',
            type: q.quoteType || 'EQUITY',
            assetType: YAHOO_TYPE_TO_ASSET[q.quoteType] || 'stock',
          });
        }
      } catch {
        // remote search is best-effort
      }
    }

    const seen = new Set();
    results = results.filter((r) => (seen.has(r.symbol) ? false : (seen.add(r.symbol), true))).slice(0, 15);
    res.json({ success: true, data: results });
  }),
);

// 7. News ---------------------------------------------------------------------------
marketRouter.get(
  '/news/:symbol',
  asyncRoute(async (req, res) => {
    try {
      const data = await getNews(symbolParam(req), { hint: hintParam(req) });
      res.json({ success: true, data });
    } catch (err) {
      if (err instanceof HttpError && err.status === 400) throw err;
      res.json({ success: true, data: [], unavailable: true });
    }
  }),
);

// 8. Screener ------------------------------------------------------------------------
marketRouter.get(
  '/screener',
  asyncRoute(async (req, res) => {
    const market = String(req.query.market || 'ALL').toUpperCase();
    const filter = String(req.query.filter || 'ALL').toUpperCase();
    const pool =
      market === 'US' ? STOCKS_DATABASE.US : market === 'BIST' ? STOCKS_DATABASE.BIST : [...STOCKS_DATABASE.US, ...STOCKS_DATABASE.BIST];
    const { data, missing } = await quotesFor(pool.map((s) => s.symbol));
    let rows = data;
    if (filter === 'GAINERS') rows = rows.filter((r) => r.changePercent > 0).sort((a, b) => b.changePercent - a.changePercent);
    else if (filter === 'LOSERS') rows = rows.filter((r) => r.changePercent < 0).sort((a, b) => a.changePercent - b.changePercent);
    else if (filter === 'VOLUME') rows = rows.filter((r) => r.volume > 0).sort((a, b) => b.volume * b.price - a.volume * a.price);
    res.json({ success: true, data: rows, missing });
  }),
);

// 9. Similar assets ---------------------------------------------------------------------
const PEERS = {
  'USDTRY=X': ['EURTRY=X', 'GBPTRY=X', 'EURUSD=X', 'DX-Y.NYB', 'GRAM_ALTIN'],
  'EURTRY=X': ['USDTRY=X', 'GBPTRY=X', 'EURUSD=X', 'GRAM_ALTIN'],
  'EURUSD=X': ['USDTRY=X', 'EURTRY=X', 'GBPTRY=X', 'DX-Y.NYB'],
  'GBPTRY=X': ['USDTRY=X', 'EURTRY=X', 'EURUSD=X'],
  'DX-Y.NYB': ['USDTRY=X', 'EURUSD=X', '^TNX', 'GC=F'],
  GRAM_ALTIN: ['GC=F', 'GRAM_GUMUS', 'SI=F', 'USDTRY=X'],
  'GC=F': ['GRAM_ALTIN', 'SI=F', 'GRAM_GUMUS', 'BZ=F'],
  GRAM_GUMUS: ['SI=F', 'GRAM_ALTIN', 'GC=F', 'HG=F'],
  'SI=F': ['GC=F', 'GRAM_GUMUS', 'GRAM_ALTIN', 'HG=F'],
  'BZ=F': ['CL=F', 'NG=F', 'HG=F', 'GC=F'],
  'CL=F': ['BZ=F', 'NG=F', 'HG=F'],
  'NG=F': ['BZ=F', 'CL=F', 'HG=F'],
  'HG=F': ['SI=F', 'BZ=F', 'CL=F', 'GC=F'],
  'BTC-USD': ['ETH-USD', 'SOL-USD', 'BNB-USD', 'XRP-USD', 'IBIT'],
  'ETH-USD': ['BTC-USD', 'SOL-USD', 'BNB-USD', 'XRP-USD'],
  'SOL-USD': ['BTC-USD', 'ETH-USD', 'BNB-USD', 'XRP-USD'],
  'XRP-USD': ['BTC-USD', 'ETH-USD', 'SOL-USD', 'BNB-USD'],
  'BNB-USD': ['BTC-USD', 'ETH-USD', 'SOL-USD', 'XRP-USD'],
  '^TNX': ['^IRX', '^VIX', 'DX-Y.NYB'],
  '^VIX': ['^TNX', '^IRX', 'SPY'],
  '^IRX': ['^TNX', '^VIX'],
  NVDA: ['AVGO', 'AMD', 'QCOM', 'ARM', 'TSM'],
  AMD: ['NVDA', 'INTC', 'AVGO', 'ARM', 'QCOM'],
  AVGO: ['NVDA', 'AMD', 'QCOM', 'TXN', 'ADI'],
  ARM: ['NVDA', 'QCOM', 'AMD', 'AVGO'],
  INTC: ['AMD', 'NVDA', 'QCOM', 'MU', 'TXN'],
  MU: ['WDC', 'STX', 'INTC', 'NVDA'],
  ASML: ['LRCX', 'AMAT', 'KLAC', 'TSM', 'NVDA'],
  SMCI: ['DELL', 'HPE', 'NVDA', 'PLTR'],
  AAPL: ['MSFT', 'GOOGL', 'AMZN', 'META', 'NVDA'],
  MSFT: ['AAPL', 'GOOGL', 'AMZN', 'ORCL', 'CRM'],
  GOOGL: ['META', 'MSFT', 'AMZN', 'AAPL', 'NFLX'],
  META: ['GOOGL', 'SNAP', 'PINS', 'MSFT', 'NFLX'],
  AMZN: ['MSFT', 'GOOGL', 'WMT', 'COST', 'SHOP'],
  PLTR: ['SNOW', 'MSTR', 'CRM', 'ORCL', 'NVDA'],
  MSTR: ['COIN', 'IBIT', 'MARA', 'RIOT'],
  COIN: ['MSTR', 'IBIT', 'HOOD', 'MARA'],
  TSLA: ['RIVN', 'LCID', 'NIO', 'NVDA', 'FROTO.IS'],
  'THYAO.IS': ['PGSUS.IS', 'TAVHL.IS', 'DAL', 'UAL'],
  'PGSUS.IS': ['THYAO.IS', 'TAVHL.IS'],
  'TAVHL.IS': ['THYAO.IS', 'PGSUS.IS'],
  'GARAN.IS': ['AKBNK.IS', 'ISCTR.IS', 'YKBNK.IS', 'VAKBN.IS', 'HALKB.IS'],
  'AKBNK.IS': ['GARAN.IS', 'ISCTR.IS', 'YKBNK.IS', 'VAKBN.IS'],
  'ISCTR.IS': ['GARAN.IS', 'AKBNK.IS', 'YKBNK.IS', 'TSKB.IS'],
  'YKBNK.IS': ['GARAN.IS', 'AKBNK.IS', 'ISCTR.IS', 'VAKBN.IS'],
  'VAKBN.IS': ['HALKB.IS', 'GARAN.IS', 'ISCTR.IS', 'AKBNK.IS'],
  'HALKB.IS': ['VAKBN.IS', 'GARAN.IS', 'ISCTR.IS', 'AKBNK.IS'],
  'ASELS.IS': ['SDTTR.IS', 'MIATK.IS', 'REEDR.IS', 'LMT'],
  'EREGL.IS': ['KRDMD.IS', 'KCAER.IS', 'SISE.IS'],
  'TUPRS.IS': ['PETKM.IS', 'ASTOR.IS', 'ENJSA.IS', 'XOM'],
  'KCHOL.IS': ['SAHOL.IS', 'ALARK.IS', 'ENKAI.IS', 'DOHOL.IS', 'AGHOL.IS'],
  'SAHOL.IS': ['KCHOL.IS', 'ALARK.IS', 'ENKAI.IS', 'AGHOL.IS'],
  'BIMAS.IS': ['MGROS.IS', 'SOKM.IS', 'TABGD.IS', 'MAVI.IS'],
  'MGROS.IS': ['BIMAS.IS', 'SOKM.IS', 'TABGD.IS'],
  'FROTO.IS': ['TOASO.IS', 'DOAS.IS', 'BRISA.IS', 'TSLA'],
  'TOASO.IS': ['FROTO.IS', 'DOAS.IS', 'BRISA.IS'],
};

marketRouter.get(
  '/similar-stocks/:symbol',
  asyncRoute(async (req, res) => {
    const asset = resolveAsset(symbolParam(req), { hint: hintParam(req) });
    if (!asset) return res.json({ success: true, data: [] });

    let peers = PEERS[asset.symbol] || [];
    if (peers.length === 0 && asset.kind === 'TEFAS') {
      // Same official fund type among the featured funds.
      const table = await getTefasReturnsTable().catch(() => new Map());
      const type = table.get(asset.symbol.replace('.IS', ''))?.fonTurAciklama;
      if (type) {
        peers = TEFAS_FEATURED_CODES.filter((c) => table.get(c)?.fonTurAciklama === type).map((c) => `${c}.IS`);
      }
    }
    if (peers.length === 0 && asset.meta) {
      const all = [...STOCKS_DATABASE.US, ...STOCKS_DATABASE.BIST, ...STOCKS_DATABASE.FUNDS];
      peers = all
        .filter((s) => s.symbol !== asset.symbol && (s.subSector === asset.meta.subSector || s.sector === asset.meta.sector))
        .map((s) => s.symbol);
    }
    peers = peers.filter((p) => p !== asset.symbol).slice(0, 5);
    const { data } = await quotesFor(peers);
    res.json({ success: true, data });
  }),
);
