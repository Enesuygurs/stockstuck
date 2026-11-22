import { describe, it, expect } from 'vitest';
import type { TFunction } from '../../../i18n';
import { SIGNAL_KEY, signalLabel, type StockKey } from './signalLabels';

const fakeT: TFunction<StockKey> = (key) => `<${key}>`;

describe('signalLabel', () => {
  it('maps every server signal string to its i18n key', () => {
    expect(signalLabel(fakeT, 'AL')).toBe('<signalBuy>');
    expect(signalLabel(fakeT, 'SAT')).toBe('<signalSell>');
    expect(signalLabel(fakeT, 'NÖTR')).toBe('<signalNeutral>');
    expect(signalLabel(fakeT, 'AŞIRI ALIM')).toBe('<signalOverbought>');
    expect(signalLabel(fakeT, 'AŞIRI SATIM')).toBe('<signalOversold>');
    expect(signalLabel(fakeT, 'POZİTİF')).toBe('<signalPositive>');
    expect(signalLabel(fakeT, 'NEGATİF')).toBe('<signalNegative>');
    expect(signalLabel(fakeT, 'BANT İÇİ')).toBe('<signalInBand>');
    expect(signalLabel(fakeT, 'N/A')).toBe('<signalNA>');
    expect(Object.keys(SIGNAL_KEY)).toHaveLength(9);
  });

  it('shows an unknown signal as sent', () => {
    expect(signalLabel(fakeT, 'YUKARI')).toBe('YUKARI');
    expect(signalLabel(fakeT, '')).toBe('');
  });
});
