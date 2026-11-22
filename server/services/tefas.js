/**
 * TEFAS (Takasbank) public fund endpoints.
 *
 * - The returns table (all ~1,000 investment funds: title, type, risk, period returns) is one
 *   request, cached for 30 minutes and shared by every caller.
 * - Price history is fetched per fund with a small concurrency limit, because firing 60+
 *   parallel requests makes TEFAS drop connections.
 */
import { TtlCache } from '../lib/cache.js';
import { createLimiter, fetchJson, NotFoundError, round } from '../lib/http.js';
import { tefasManagerFromTitle, tefasSectorFromType } from '../data/tefasFunds.js';

const ROOT = 'https://www.tefas.gov.tr';
const PRICE_ENDPOINT = `${ROOT}/api/funds/fonFiyatBilgiGetir`;
const RETURNS_ENDPOINT = `${ROOT}/api/funds/fonGetiriBazliBilgiGetir`;
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  'Content-Type': 'application/json',
  Accept: 'application/json, text/plain, */*',
  Origin: ROOT,
  Referer: `${ROOT}/FonAnaliz.aspx`,
};

const limit = createLimiter(4);
const tableCache = new TtlCache({ maxEntries: 2 });
const priceCache = new TtlCache({ maxEntries: 1000 });

const PERIODS = [1, 3, 6, 12, 36, 60];

export async function getTefasReturnsTable() {
  return tableCache.getOrLoad('returns', 30 * 60_000, async () => {
    const payload = {
      dil: 'TR',
      fonTipi: 'YAT',
      kurucuKodu: null,
      sfonTurKod: null,
      fonTurAciklama: null,
      islem: 1,
      fonTurKod: null,
      fonGrubu: null,
      donemGetiri1a: '1',
      donemGetiri3a: '1',
      donemGetiri6a: '1',
      donemGetiri1y: '1',
      donemGetiriyb: '1',
      donemGetiri3y: '1',
      donemGetiri5y: '1',
      basTarih: null,
      bitTarih: null,
      calismaTipi: 2,
      getiriOrani: '1',
    };
    const data = await limit(() =>
      fetchJson(RETURNS_ENDPOINT, { method: 'POST', headers: HEADERS, body: JSON.stringify(payload), timeoutMs: 12_000 }),
    );
    const map = new Map();
    for (const item of data?.resultList || []) {
      if (item?.fonKodu) map.set(String(item.fonKodu).toUpperCase().trim(), item);
    }
    if (map.size === 0) throw new NotFoundError('TEFAS returned an empty fund table');
    return map;
  });
}

export async function isTefasFundCode(code) {
  try {
    const table = await getTefasReturnsTable();
    return table.has(code);
  } catch {
    return false;
  }
}

/**
 * Daily NAV history: [{ tarih: 'YYYY-MM-DD', fiyat, fonUnvan, kategoriDerece, kategoriFonSay }]
 */
export async function getTefasPriceHistory(code, periodMonths = 1) {
  const period = PERIODS.includes(periodMonths) ? periodMonths : 12;
  return priceCache.getOrLoad(`${code}|${period}`, 10 * 60_000, async () => {
    const data = await limit(() =>
      fetchJson(PRICE_ENDPOINT, {
        method: 'POST',
        headers: { ...HEADERS, Referer: `${ROOT}/FonAnaliz.aspx?FonKod=${code}` },
        body: JSON.stringify({ fonKodu: code, dil: 'TR', periyod: period }),
        timeoutMs: 9000,
      }),
    );
    const list = (data?.resultList || []).filter((p) => Number.isFinite(p?.fiyat) && p.fiyat > 0 && p.tarih);
    if (list.length === 0) throw new NotFoundError(`TEFAS has no prices for ${code}`);
    return list;
  });
}

function pct(v) {
  return Number.isFinite(v) ? round(v, 2) : null;
}

function navTime(isoDate) {
  // TEFAS publishes one NAV per business day; anchor it at 18:00 Istanbul (15:00 UTC).
  return Math.floor(new Date(`${isoDate}T15:00:00Z`).getTime() / 1000);
}

export async function getTefasQuote(code) {
  const [history, table] = await Promise.all([getTefasPriceHistory(code, 12), getTefasReturnsTable().catch(() => new Map())]);
  const info = table.get(code);
  const last = history[history.length - 1];
  const prev = history.length > 1 ? history[history.length - 2] : last;
  const price = last.fiyat;
  const previousClose = prev.fiyat;
  const change = price - previousClose;
  const prices = history.map((p) => p.fiyat);
  const weekAgo = history.length > 5 ? history[history.length - 6].fiyat : null;
  const title = last.fonUnvan || info?.fonUnvan || code;
  const fundType = info?.fonTurAciklama || null;

  return {
    symbol: `${code}.IS`,
    shortName: code,
    longName: title,
    trName: title,
    currency: 'TRY',
    exchange: 'TEFAS',
    category: 'TEFAS',
    assetType: 'fund',
    sector: fundType ? tefasSectorFromType(fundType) : 'TEFAS',
    subSector: fundType,
    manager: tefasManagerFromTitle(title),
    fee: null,
    risk: info?.riskDegeri ? Number.parseInt(info.riskDegeri, 10) || null : null,
    price: round(price, 6),
    change: round(change, 6),
    changePercent: previousClose > 0 ? round((change / previousClose) * 100, 2) : 0,
    previousClose: round(previousClose, 6),
    dayHigh: round(price, 6),
    dayLow: round(price, 6),
    fiftyTwoWeekHigh: round(Math.max(...prices), 6),
    fiftyTwoWeekLow: round(Math.min(...prices), 6),
    volume: null,
    marketCap: null,
    pricingType: 'DAILY_NAV',
    navDate: last.tarih,
    returns: {
      return1w: weekAgo ? round(((price - weekAgo) / weekAgo) * 100, 2) : null,
      return1m: pct(info?.getiri1a),
      return3m: pct(info?.getiri3a),
      return6m: pct(info?.getiri6a),
      returnYtd: pct(info?.getiriyb),
      return1y: pct(info?.getiri1y),
      return3y: pct(info?.getiri3y),
      return5y: pct(info?.getiri5y),
      categoryRank: last.kategoriDerece && last.kategoriFonSay ? `${last.kategoriDerece} / ${last.kategoriFonSay}` : null,
    },
    dataSource: 'tefas',
    timestamp: navTime(last.tarih) * 1000,
  };
}

/** Lightweight listing entry built only from the returns table (no per-fund price call). */
export function tefasListingFromTable(code, info) {
  if (!info) return null;
  return {
    symbol: `${code}.IS`,
    shortName: code,
    name: info.fonUnvan,
    trName: info.fonUnvan,
    currency: 'TRY',
    exchange: 'TEFAS',
    category: 'TEFAS',
    sector: tefasSectorFromType(info.fonTurAciklama),
    subSector: info.fonTurAciklama,
    manager: tefasManagerFromTitle(info.fonUnvan),
    risk: info.riskDegeri ? Number.parseInt(info.riskDegeri, 10) || null : null,
    returns: {
      return1m: pct(info.getiri1a),
      return3m: pct(info.getiri3a),
      return6m: pct(info.getiri6a),
      returnYtd: pct(info.getiriyb),
      return1y: pct(info.getiri1y),
      return3y: pct(info.getiri3y),
      return5y: pct(info.getiri5y),
    },
  };
}

const RANGE_TO_PERIOD = { '1d': 1, '5d': 1, '1mo': 1, '3mo': 3, '6mo': 6, ytd: 12, '1y': 12, '2y': 36, '5y': 60, '10y': 60, max: 60 };

/**
 * NAV candles. TEFAS only has one price per day, so open=high=low=close and volume is null.
 */
export async function getTefasCandles(code, range = '1mo') {
  const history = await getTefasPriceHistory(code, RANGE_TO_PERIOD[range] || 12);
  let list = history;
  if (range === '1d') list = history.slice(-2);
  else if (range === '5d') list = history.slice(-6);
  else if (range === 'ytd') {
    const year = String(new Date().getFullYear());
    const ytd = history.filter((p) => p.tarih.startsWith(year));
    list = ytd.length >= 2 ? ytd : history.slice(-2);
  } else if (range === '2y') {
    const cutoff = new Date();
    cutoff.setFullYear(cutoff.getFullYear() - 2);
    const iso = cutoff.toISOString().slice(0, 10);
    list = history.filter((p) => p.tarih >= iso);
  }
  return list.map((p) => ({ time: navTime(p.tarih), open: p.fiyat, high: p.fiyat, low: p.fiyat, close: p.fiyat, volume: null }));
}
