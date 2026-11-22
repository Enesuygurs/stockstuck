import { describe, expect, it } from 'vitest';
import { isValidSymbol, resolveAsset } from './assets.js';

describe('resolveAsset', () => {
  it('never treats US ETFs as TEFAS funds', () => {
    for (const s of ['SPY', 'QQQ', 'GLD', 'TLT', 'AIQ']) {
      expect(resolveAsset(s)).toMatchObject({ kind: 'ETF', source: 'yahoo', currency: 'USD', assetType: 'fund' });
    }
  });

  it('resolves canonical TEFAS symbols and the fund route hint', () => {
    expect(resolveAsset('TTE.IS')).toMatchObject({ symbol: 'TTE.IS', kind: 'TEFAS', source: 'tefas', currency: 'TRY' });
    expect(resolveAsset('AFT', { hint: 'fund' })).toMatchObject({ symbol: 'AFT.IS', kind: 'TEFAS' });
  });

  it('tries the exchange first for unknown bare 3-letter codes', () => {
    expect(resolveAsset('IBM')).toMatchObject({ symbol: 'IBM', source: 'auto' });
    expect(resolveAsset('TTE')).toMatchObject({ symbol: 'TTE', source: 'auto', assetType: 'stock' });
  });

  it('adds .IS to known BIST tickers typed without it', () => {
    expect(resolveAsset('thyao')).toMatchObject({ symbol: 'THYAO.IS', kind: 'EQUITY', currency: 'TRY' });
  });

  it('classifies macro, crypto, forex and indices', () => {
    expect(resolveAsset('GRAM_ALTIN')).toMatchObject({ kind: 'DERIVED', source: 'derived', currency: 'TRY' });
    expect(resolveAsset('USDTRY=X')).toMatchObject({ kind: 'FOREX', currency: 'TRY' });
    expect(resolveAsset('BTC-USD')).toMatchObject({ kind: 'CRYPTO', assetType: 'crypto' });
    expect(resolveAsset('^GSPC')).toMatchObject({ kind: 'INDEX' });
    expect(resolveAsset('CL=F')).toMatchObject({ kind: 'COMMODITY' });
  });

  it('rejects invalid input', () => {
    expect(resolveAsset('XX(Y')).toBeNull();
    expect(resolveAsset('')).toBeNull();
    expect(isValidSymbol('A'.repeat(21))).toBe(false);
  });
});
