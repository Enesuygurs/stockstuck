/**
 * Shared number / currency formatting. Always pass the asset's own currency
 * (quote.currency, position.currency) - never infer it from unrelated UI state.
 */

const CURRENCY_SYMBOLS: Record<string, string> = { TRY: '₺', USD: '$', EUR: '€', GBP: '£' };

export function currencySymbol(currency?: string | null): string {
  if (!currency) return '';
  return CURRENCY_SYMBOLS[currency] ?? `${currency} `;
}

/** Fallback only, for stored items that predate the currency field. */
export function inferCurrency(symbol: string): 'TRY' | 'USD' {
  const s = symbol.toUpperCase();
  if (s.endsWith('.IS') || s.startsWith('GRAM_') || /TRY=X$/.test(s) || /^[A-Z0-9]{3}$/.test(s)) return 'TRY';
  return 'USD';
}

export function priceDecimals(price: number | null | undefined, opts: { isFund?: boolean } = {}): number {
  if (opts.isFund) return 6;
  if (price === null || price === undefined || !Number.isFinite(price)) return 2;
  const abs = Math.abs(price);
  if (abs > 0 && abs < 1) return 6;
  if (abs < 10) return 4;
  return 2;
}

const localeFor = (currency?: string | null) => (currency === 'TRY' ? 'tr-TR' : 'en-US');

export function formatPrice(
  value: number | null | undefined,
  currency?: string | null,
  opts: { decimals?: number; isFund?: boolean; signed?: boolean } = {},
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '-';
  const decimals = opts.decimals ?? priceDecimals(value, { isFund: opts.isFund });
  const body = Math.abs(value).toLocaleString(localeFor(currency), {
    minimumFractionDigits: Math.min(2, decimals),
    maximumFractionDigits: decimals,
  });
  const sign = value < 0 ? '-' : opts.signed && value > 0 ? '+' : '';
  return `${sign}${currencySymbol(currency)}${body}`;
}

export function formatPercent(value: number | null | undefined, opts: { decimals?: number; signed?: boolean } = {}): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '-';
  const { decimals = 2, signed = true } = opts;
  return `${signed && value > 0 ? '+' : ''}${value.toFixed(decimals)}%`;
}

export function formatCompact(value: number | null | undefined, language: 'tr' | 'en' = 'tr'): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '-';
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  const units: [number, string, string][] = [
    [1e12, ' Trilyon', 'T'],
    [1e9, ' Milyar', 'B'],
    [1e6, ' Milyon', 'M'],
  ];
  for (const [size, tr, en] of units) {
    if (abs >= size) return `${sign}${(abs / size).toFixed(2)}${language === 'tr' ? tr : en}`;
  }
  if (abs >= 1e3) return `${sign}${(abs / 1e3).toFixed(1)}K`;
  return `${sign}${abs.toLocaleString(language === 'tr' ? 'tr-TR' : 'en-US', { maximumFractionDigits: 2 })}`;
}

const uiLocale = (language: 'tr' | 'en') => (language === 'tr' ? 'tr-TR' : 'en-US');

/** Date in the UI language. `short` drops the year (chart axes); `withTime` adds HH:MM. */
export function formatDate(
  ms: number | null | undefined,
  language: 'tr' | 'en' = 'tr',
  withTime = false,
  opts: { short?: boolean } = {},
): string {
  if (!ms) return '-';
  return new Date(ms).toLocaleString(uiLocale(language), {
    ...(opts.short ? {} : { year: 'numeric' }),
    month: 'short',
    day: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
}

/** Plain number (no currency) in the UI language, e.g. share quantities, volumes, chart axes. */
export function formatNumber(value: number | null | undefined, language: 'tr' | 'en' = 'tr', opts?: Intl.NumberFormatOptions): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '-';
  return value.toLocaleString(uiLocale(language), opts);
}

/** Clock time (HH:MM) in the UI language. */
export function formatClock(ms: number, language: 'tr' | 'en' = 'tr'): string {
  return new Date(ms).toLocaleTimeString(uiLocale(language), { hour: '2-digit', minute: '2-digit' });
}

/** Parses user input that may use a comma decimal separator. Returns NaN when invalid. */
export function parseDecimal(input: string): number {
  const cleaned = input.trim().replace(/\s/g, '').replace(',', '.');
  if (!/^-?\d*\.?\d+$/.test(cleaned) && !/^-?\d+\.?$/.test(cleaned)) return NaN;
  return Number.parseFloat(cleaned);
}
