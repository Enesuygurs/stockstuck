import type { TFunction } from '../../../i18n';
import type messages from '../../../i18n/locales/stock';

export type StockKey = keyof typeof messages.tr;

/** Indicator signals arrive as Turkish labels from the API (server/services/technical.js). */
export const SIGNAL_KEY: Record<string, StockKey> = {
  AL: 'signalBuy',
  SAT: 'signalSell',
  NÖTR: 'signalNeutral',
  'AŞIRI ALIM': 'signalOverbought',
  'AŞIRI SATIM': 'signalOversold',
  POZİTİF: 'signalPositive',
  NEGATİF: 'signalNegative',
  'BANT İÇİ': 'signalInBand',
  'N/A': 'signalNA',
};

/** Translated signal label; an unknown value is shown as sent. */
export const signalLabel = (t: TFunction<StockKey>, signal: string) => {
  const key = SIGNAL_KEY[signal];
  return key ? t(key) : signal;
};
