import type { Language } from '../../i18n';
import { formatPrice } from '../../utils/format';
import { formatNumber } from '../../utils/format';

/** Price / money / share-quantity formatters for one asset (its currency, fund precision, UI language). */
export function assetFormatters(cur: string | undefined, isFund: boolean, language: Language) {
  return {
    unitPrice: (v: number | null | undefined) => formatPrice(v, cur, { isFund }),
    money: (v: number | null | undefined, signed = false) => formatPrice(v, cur, { decimals: 2, signed }),
    fmtShares: (n: number) => formatNumber(n, language, { maximumFractionDigits: 6 }),
  };
}

export type AssetFormatters = ReturnType<typeof assetFormatters>;
