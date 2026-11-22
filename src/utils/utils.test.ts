import { describe, expect, it } from 'vitest';
import { formatCompact, formatPercent, formatPrice, inferCurrency, parseDecimal, priceDecimals } from './format';
import { displaySymbol, getAssetType, getAssetUrl, parseAssetRoute, toApiSymbol } from './assetUrl';
import { defineMessages, interpolate, translate } from '../i18n';

describe('format', () => {
  it('formats prices with the asset currency and sign before the symbol', () => {
    expect(formatPrice(1234.5, 'TRY')).toBe('₺1.234,50');
    expect(formatPrice(-12, 'USD')).toBe('-$12.00');
    expect(formatPrice(5, 'USD', { signed: true })).toBe('+$5.00'); // up to 4 decimals, trailing zeros trimmed to 2
    expect(formatPrice(null, 'USD')).toBe('-');
    expect(formatPrice(0.850056, 'TRY', { isFund: true })).toBe('₺0,850056');
  });

  it('formats percentages and compact numbers', () => {
    expect(formatPercent(1.234)).toBe('+1.23%');
    expect(formatPercent(-0.5, { decimals: 1 })).toBe('-0.5%');
    expect(formatPercent(undefined)).toBe('-');
    expect(formatCompact(2_500_000_000, 'en')).toBe('2.50B');
    expect(formatCompact(2_500_000_000, 'tr')).toBe('2.50 Milyar');
    expect(formatCompact(-3_000_000, 'en')).toBe('-3.00M');
  });

  it('parses comma or dot decimals', () => {
    expect(parseDecimal('12,5')).toBe(12.5);
    expect(parseDecimal('0.85')).toBe(0.85);
    expect(parseDecimal('abc')).toBeNaN();
  });

  it('infers currency and decimals as a fallback', () => {
    expect(inferCurrency('THYAO.IS')).toBe('TRY');
    expect(inferCurrency('GRAM_ALTIN')).toBe('TRY');
    expect(inferCurrency('AAPL')).toBe('USD');
    expect(priceDecimals(0.5)).toBe(6);
    expect(priceDecimals(5)).toBe(4);
    expect(priceDecimals(500)).toBe(2);
  });
});

describe('assetUrl', () => {
  it('routes TEFAS funds without the .IS suffix and maps them back for the API', () => {
    expect(getAssetUrl('AFT.IS')).toBe('/fund/AFT');
    expect(parseAssetRoute('/fund/AFT')).toEqual({ type: 'fund', symbol: 'AFT.IS' });
    expect(toApiSymbol('tte', 'fund')).toBe('TTE.IS');
    expect(displaySymbol('AFT.IS')).toBe('AFT');
  });

  it('keeps US ETFs and known 3-letter tickers out of the fund-code path', () => {
    expect(getAssetType('SPY')).toBe('fund');
    expect(toApiSymbol('SPY', 'fund')).toBe('SPY.IS'); // only when explicitly routed as a TEFAS fund
    expect(getAssetType('IBM')).toBe('stock');
    expect(getAssetUrl('TTE', 'stock')).toBe('/stock/TTE');
  });

  it('classifies other asset types', () => {
    expect(getAssetType('USDTRY=X')).toBe('forex');
    expect(getAssetType('BTC-USD')).toBe('crypto');
    expect(getAssetType('GRAM_ALTIN')).toBe('commodity');
    expect(getAssetType('^GSPC')).toBe('index');
    expect(getAssetType('XU100.IS')).toBe('index');
    expect(getAssetType('THYAO.IS')).toBe('stock');
  });

  it('parses legacy Turkish routes and ignores unrelated paths', () => {
    expect(parseAssetRoute('/hisse/THYAO.IS')).toEqual({ type: 'stock', symbol: 'THYAO.IS' });
    expect(parseAssetRoute('/portfolio')).toBeNull();
  });
});

describe('i18n', () => {
  const messages = defineMessages({ hello: 'Merhaba {name}', only: 'Sadece TR' }, { hello: 'Hello {name}', only: '' });

  it('translates with interpolation', () => {
    expect(translate(messages, 'tr', 'hello', { name: 'Enes' })).toBe('Merhaba Enes');
    expect(translate(messages, 'en', 'hello', { name: 'Enes' })).toBe('Hello Enes');
  });

  it('leaves unknown placeholders untouched', () => {
    expect(interpolate('{a} {b}', { a: 1 })).toBe('1 {b}');
  });
});
