/** Pure helpers of the buy/sell form (quantity, validation, estimated P&L). Covered by portfolioMath.test.ts. */
import type { PortfolioPosition } from '../../types/stock';
import { EPS, todayStr, validPrice } from './portfolioMath';

export type TradeMode = 'BUY' | 'SELL';
export type TradeInputType = 'SHARES' | 'CASH';

/** Default quantity offered when opening the trade form for an asset at `price`. */
export function defaultOrderShares(price: number | null): number {
  if (price === null) return 1;
  if (price > 5000) return 0.05;
  if (price > 500) return 1;
  return 10;
}

/** Shares implied by the active input: the typed quantity, or amount / price (6 decimals). 0 when not computable. */
export function orderShares(inputType: TradeInputType, sharesInput: number, cashInput: number, price: number): number {
  if (inputType === 'SHARES') return Number.isFinite(sharesInput) ? sharesInput : 0;
  return validPrice(price) && Number.isFinite(cashInput) ? Number((cashInput / price).toFixed(6)) : 0;
}

/** Realized P&L a sale at `price` would book against the position's average cost. */
export function estimateRealizedPnl(position: PortfolioPosition, shares: number, price: number): number {
  return (price - position.avgBuyPrice) * Math.min(shares, position.shares);
}

export type TradeValidation =
  | { code: 'noPositionToSell' }
  | { code: 'invalidPrice' }
  | { code: 'invalidQuantity' }
  | { code: 'exceedsHolding'; held: number }
  | { code: 'missingDate' }
  | { code: 'futureDate' };

/** First problem with an order, or null when it can be recorded. */
export function validateTrade(order: {
  mode: TradeMode;
  position: PortfolioPosition | undefined;
  price: number;
  shares: number;
  date: string;
  today?: string;
}): TradeValidation | null {
  const { mode, position, price, shares, date, today = todayStr() } = order;
  if (mode === 'SELL' && !position) return { code: 'noPositionToSell' };
  if (!validPrice(price)) return { code: 'invalidPrice' };
  if (!(shares > 0)) return { code: 'invalidQuantity' };
  if (mode === 'SELL' && position && shares > position.shares + EPS) return { code: 'exceedsHolding', held: position.shares };
  if (!date) return { code: 'missingDate' };
  if (date > today) return { code: 'futureDate' };
  return null;
}
