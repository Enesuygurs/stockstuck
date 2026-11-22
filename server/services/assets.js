/**
 * Single source of truth for "what is this symbol?".
 *
 * Every symbol is resolved to:
 *   - symbol    canonical form used everywhere (THYAO.IS, AAPL, TTE.IS for TEFAS funds, USDTRY=X ...)
 *   - kind      EQUITY | ETF | TEFAS | FOREX | COMMODITY | CRYPTO | RATE | INDEX | DERIVED
 *   - assetType route family used by the client: stock | fund | commodity | forex | crypto | index
 *   - source    yahoo | tefas | derived | auto (bare 3-letter code: try exchange first, then TEFAS)
 *   - currency  best known quote currency (Yahoo metadata wins at runtime)
 *   - meta      static database entry (names, sector...) when we have one
 *
 * Canonical TEFAS symbols always carry `.IS` and exactly three characters (e.g. `TTE.IS`).
 * BIST equities have 4+ letter tickers, so `XXX.IS` is never ambiguous.
 */
import { STOCKS_DATABASE, MARKET_INDICES, MACRO_ASSETS } from '../data/stockDatabase.js';
import { BIST_ETFS, TEFAS_FEATURED_CODES } from '../data/tefasFunds.js';

const MACRO_KIND = { FOREX: 'FOREX', COMMODITY: 'COMMODITY', CRYPTO: 'CRYPTO', BONDS: 'RATE' };
const ASSET_TYPE_BY_KIND = {
  EQUITY: 'stock',
  ETF: 'fund',
  TEFAS: 'fund',
  FOREX: 'forex',
  COMMODITY: 'commodity',
  CRYPTO: 'crypto',
  RATE: 'index',
  INDEX: 'index',
  DERIVED: 'commodity',
};

const registry = new Map();

function register(symbol, entry) {
  const key = symbol.toUpperCase();
  if (!registry.has(key)) registry.set(key, { symbol: key, ...entry });
}

for (const s of STOCKS_DATABASE.US) register(s.symbol, { kind: 'EQUITY', currency: 'USD', source: 'yahoo', meta: s });
for (const s of STOCKS_DATABASE.BIST) register(s.symbol, { kind: 'EQUITY', currency: 'TRY', source: 'yahoo', meta: s });
for (const s of STOCKS_DATABASE.FUNDS) register(s.symbol, { kind: 'ETF', currency: 'USD', source: 'yahoo', meta: s });
for (const s of BIST_ETFS) register(s.symbol, { kind: 'ETF', currency: 'TRY', source: 'yahoo', meta: s });
for (const m of MACRO_ASSETS) {
  const derived = m.symbol.startsWith('GRAM_');
  register(m.symbol, {
    kind: derived ? 'DERIVED' : MACRO_KIND[m.category] || 'COMMODITY',
    currency: m.currency,
    source: derived ? 'derived' : 'yahoo',
    meta: m,
  });
}
for (const i of MARKET_INDICES) {
  register(i.symbol, { kind: 'INDEX', currency: i.market === 'TR' ? 'TRY' : 'USD', source: 'yahoo', meta: i });
}
for (const code of TEFAS_FEATURED_CODES) {
  register(`${code}.IS`, { kind: 'TEFAS', currency: 'TRY', source: 'tefas', meta: null });
}

const TEFAS_CANONICAL = /^[A-Z0-9]{3}\.IS$/;
const BARE_THREE = /^[A-Z0-9]{3}$/;
const VALID_SYMBOL = /^[A-Z0-9^=._-]{1,20}$/;

export function isValidSymbol(raw) {
  return typeof raw === 'string' && VALID_SYMBOL.test(raw.trim().toUpperCase());
}

/**
 * @param {string} raw user / route supplied symbol
 * @param {{ hint?: 'fund'|'stock'|'commodity'|'forex'|'crypto'|'index' }} [opts]
 */
export function resolveAsset(raw, { hint } = {}) {
  const sym = String(raw || '')
    .trim()
    .toUpperCase();
  if (!isValidSymbol(sym)) return null;

  const exact = registry.get(sym);
  if (exact) return withType(exact);

  if (TEFAS_CANONICAL.test(sym)) {
    return withType({ symbol: sym, kind: 'TEFAS', currency: 'TRY', source: 'tefas', meta: null });
  }

  if (BARE_THREE.test(sym)) {
    if (hint === 'fund') {
      const tefasSym = `${sym}.IS`;
      return withType(registry.get(tefasSym) || { symbol: tefasSym, kind: 'TEFAS', currency: 'TRY', source: 'tefas', meta: null });
    }
    // Unknown bare 3-letter code: could be a US ticker (IBM) or a TEFAS fund (AFT).
    return withType({ symbol: sym, kind: 'EQUITY', currency: 'USD', source: 'auto', meta: null });
  }

  // Bare BIST ticker typed without the suffix (THYAO -> THYAO.IS) when we know it.
  const bist = registry.get(`${sym}.IS`);
  if (bist && bist.kind === 'EQUITY') return withType(bist);

  if (sym.endsWith('=X'))
    return withType({ symbol: sym, kind: 'FOREX', currency: sym.includes('TRY') ? 'TRY' : 'USD', source: 'yahoo', meta: null });
  if (sym.endsWith('=F')) return withType({ symbol: sym, kind: 'COMMODITY', currency: 'USD', source: 'yahoo', meta: null });
  if (/-(USD|EUR|TRY)$/.test(sym))
    return withType({ symbol: sym, kind: 'CRYPTO', currency: sym.split('-')[1], source: 'yahoo', meta: null });
  if (sym.startsWith('^')) return withType({ symbol: sym, kind: 'INDEX', currency: 'USD', source: 'yahoo', meta: null });
  if (sym.endsWith('.IS')) return withType({ symbol: sym, kind: 'EQUITY', currency: 'TRY', source: 'yahoo', meta: null });

  return withType({ symbol: sym, kind: 'EQUITY', currency: 'USD', source: 'yahoo', meta: null });
}

function withType(entry) {
  return { ...entry, assetType: ASSET_TYPE_BY_KIND[entry.kind] || 'stock' };
}

export function tefasCode(symbol) {
  return String(symbol).toUpperCase().replace(/\.IS$/, '');
}

export function getRegistryEntries() {
  return [...registry.values()].map(withType);
}

/** Static metadata used by search (no network). */
export function searchableEntries() {
  return [...STOCKS_DATABASE.US, ...STOCKS_DATABASE.BIST, ...STOCKS_DATABASE.FUNDS, ...BIST_ETFS, ...MARKET_INDICES, ...MACRO_ASSETS];
}
