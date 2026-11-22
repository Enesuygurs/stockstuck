import type { TechnicalRating } from '../../../types/stock';

/** Same bands as the server (server/services/technical.js ratingForScore). */
export const RATING_ZONE: Record<TechnicalRating, number> = {
  'GÜÇLÜ SAT': 0,
  SAT: 1,
  NÖTR: 2,
  AL: 3,
  'GÜÇLÜ AL': 4,
};

/** 0 = strong sell ... 4 = strong buy, from a 0-100 score. */
export const zoneForScore = (score: number) => (score >= 80 ? 4 : score >= 60 ? 3 : score > 40 ? 2 : score > 20 ? 1 : 0);

/** Zone from the server's rating (so the badge and the dial always agree); falls back to the score. */
export const ratingZone = (rating: TechnicalRating, score: number): number => RATING_ZONE[rating] ?? zoneForScore(score);
