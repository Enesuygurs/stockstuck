/**
 * Asset routing. Mirrors server/services/assets.js so links, API calls and stored
 * symbols agree on what a symbol is.
 *
 *   /stock/:symbol   equities (BIST `.IS` and global)
 *   /fund/:symbol    TEFAS funds (`/fund/AFT` -> API symbol `AFT.IS`) and ETFs
 *   /commodity, /forex, /crypto, /index
 */
import type { AssetType } from '../types/stock';

export type AssetTypeCategory = AssetType;

const TEFAS_SYMBOL = /^[A-Z0-9]{3}\.IS$/;
const BARE_THREE = /^[A-Z0-9]{3}$/;

const KNOWN_INDICES = new Set(['XU100.IS', 'XU030.IS', 'XUTUM.IS', 'XBANK.IS', 'XUSIN.IS']);

const KNOWN_ETFS = new Set([
  'SPY',
  'QQQ',
  'VOO',
  'VTI',
  'IVV',
  'DIA',
  'IWM',
  'VT',
  'SCHD',
  'JEPI',
  'JEPQ',
  'VEA',
  'VWO',
  'EEM',
  'TQQQ',
  'SQQQ',
  'SOXL',
  'SOXS',
  'NVDL',
  'TSLL',
  'SMH',
  'SOXX',
  'XLK',
  'VGT',
  'XLF',
  'XLE',
  'XLV',
  'XLI',
  'XLU',
  'ARKK',
  'BOTZ',
  'AIQ',
  'KWEB',
  'URNM',
  'VNQ',
  'IBIT',
  'FBTC',
  'ARKB',
  'BITO',
  'ETHA',
  'GLD',
  'IAU',
  'SLV',
  'GDX',
  'USO',
  'TLT',
  'BND',
  'HYG',
  'GLDTR.IS',
  'USDTR.IS',
  'ZPX30.IS',
]);

/** 3-letter US tickers the app knows about (so they are not mistaken for TEFAS codes). */
const KNOWN_US_THREE = new Set([
  'AMD',
  'ARM',
  'JPM',
  'BAC',
  'LLY',
  'UNH',
  'JNJ',
  'PFE',
  'XOM',
  'CVX',
  'CAT',
  'WMT',
  'MCD',
  'NKE',
  'DIS',
  'CRM',
  'IBM',
  'TSM',
  'DAL',
  'UAL',
  'LMT',
  'NIO',
  'WDC',
  'STX',
  'HPE',
  'COP',
  'SLB',
  'EOG',
  'OXY',
  'HON',
  'UNP',
  'RTX',
  'BMY',
  'MRK',
  'TMO',
  'DHR',
  'AXP',
  'BLK',
  'TXN',
  'ADI',
  'MU',
  'GE',
  'BA',
  'KO',
  'PG',
  'MA',
  'GS',
  'MS',
  'V',
  'C',
]);

const ROUTE_PREFIX_TYPES: Record<string, AssetType | undefined> = {
  stock: 'stock',
  hisse: 'stock',
  fund: 'fund',
  fon: 'fund',
  commodity: 'commodity',
  emtia: 'commodity',
  forex: 'forex',
  doviz: 'forex',
  crypto: 'crypto',
  kripto: 'crypto',
  index: 'index',
  endeks: 'index',
  asset: undefined,
  varlik: undefined,
};

export const ASSET_ROUTE_PREFIXES = Object.keys(ROUTE_PREFIX_TYPES);

export function getAssetType(symbol: string, hint?: AssetType): AssetType {
  if (hint) return hint;
  const s = (symbol || '').toUpperCase().trim();
  if (!s) return 'stock';
  if (TEFAS_SYMBOL.test(s) || KNOWN_ETFS.has(s)) return 'fund';
  if (s.startsWith('GRAM_') || s.endsWith('=F')) return 'commodity';
  if (s.endsWith('=X')) return 'forex';
  if (/-(USD|EUR|TRY)$/.test(s)) return 'crypto';
  if (s.startsWith('^') || KNOWN_INDICES.has(s) || s === 'DX-Y.NYB') return 'index';
  // Bare 3-letter codes that are not known US tickers are treated as TEFAS fund codes.
  if (BARE_THREE.test(s) && !KNOWN_US_THREE.has(s)) return 'fund';
  return 'stock';
}

/** Symbol to send to the API for a route like /fund/AFT. */
export function toApiSymbol(symbol: string, type?: AssetType): string {
  const s = (symbol || '').toUpperCase().trim();
  if (type === 'fund' && BARE_THREE.test(s)) return `${s}.IS`;
  return s;
}

/** Symbol shown in URLs and badges (`AFT.IS` -> `AFT`). */
export function displaySymbol(symbol: string): string {
  return symbol.replace(/\.IS$/i, '');
}

export function getAssetUrl(symbol: string, hint?: AssetType): string {
  const s = (symbol || '').toUpperCase().trim();
  const type = getAssetType(s, hint);
  const urlSymbol = TEFAS_SYMBOL.test(s) ? s.replace('.IS', '') : s;
  return `/${type}/${encodeURIComponent(urlSymbol)}`;
}

/** Parses `/fund/AFT`, `/hisse/THYAO.IS`, ... into the route type and the API symbol. */
export function parseAssetRoute(pathname: string): { type?: AssetType; symbol: string } | null {
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length < 2 || !(parts[0] in ROUTE_PREFIX_TYPES)) return null;
  const type = ROUTE_PREFIX_TYPES[parts[0]];
  let raw: string;
  try {
    raw = decodeURIComponent(parts[1]);
  } catch {
    raw = parts[1];
  }
  return { type, symbol: toApiSymbol(raw, type) };
}

export function getAssetCategoryLabel(
  symbol: string,
  language: 'tr' | 'en' = 'tr',
  hint?: AssetType,
): { category: AssetType; label: string } {
  const category = getAssetType(symbol, hint);
  const tr = language === 'tr';
  switch (category) {
    case 'fund':
      return { category, label: tr ? 'Yatırım Fonları & ETF' : 'Funds & ETFs' };
    case 'commodity':
      return { category, label: tr ? 'Değerli Maden & Emtia' : 'Commodities' };
    case 'forex':
      return { category, label: tr ? 'Döviz & Kurlar' : 'Currencies & Forex' };
    case 'crypto':
      return { category, label: tr ? 'Kripto Varlıklar' : 'Crypto Assets' };
    case 'index':
      return { category, label: tr ? 'Piyasa Endeksleri' : 'Market Indices' };
    default:
      return {
        category,
        label: symbol.endsWith('.IS') ? (tr ? 'BIST Hisseleri' : 'BIST Equities') : tr ? 'Global Hisseler' : 'Global Equities',
      };
  }
}
