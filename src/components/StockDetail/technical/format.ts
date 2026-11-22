import { formatPrice, priceDecimals } from '../../../utils/format';

export const fmtNum = (v: number | null | undefined, decimals = 2) =>
  typeof v === 'number' && Number.isFinite(v) ? v.toFixed(decimals) : '-';

/** Price-unit value (target / stop / ATR): currency-formatted when the currency is known. */
export const makeFmtPx = (currency: string | undefined, isFund: boolean) => (v: number | null | undefined) =>
  currency ? formatPrice(v, currency, { isFund }) : fmtNum(v, priceDecimals(v ?? null, { isFund }));
