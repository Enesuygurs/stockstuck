import { describe, it, expect } from 'vitest';
import type { TechnicalRating } from '../../../types/stock';
import { ratingZone, zoneForScore } from './rating';

describe('zoneForScore', () => {
  it('uses the server bands (>=80, >=60, >40, >20)', () => {
    expect(zoneForScore(100)).toBe(4);
    expect(zoneForScore(80)).toBe(4);
    expect(zoneForScore(79)).toBe(3);
    expect(zoneForScore(60)).toBe(3);
    expect(zoneForScore(59)).toBe(2);
    expect(zoneForScore(41)).toBe(2);
    expect(zoneForScore(40)).toBe(1);
    expect(zoneForScore(21)).toBe(1);
    expect(zoneForScore(20)).toBe(0);
    expect(zoneForScore(0)).toBe(0);
  });
});

describe('ratingZone', () => {
  it('follows the server rating, not the score', () => {
    expect(ratingZone('GÜÇLÜ SAT', 90)).toBe(0);
    expect(ratingZone('SAT', 90)).toBe(1);
    expect(ratingZone('NÖTR', 0)).toBe(2);
    expect(ratingZone('AL', 0)).toBe(3);
    expect(ratingZone('GÜÇLÜ AL', 0)).toBe(4);
  });

  it('falls back to the score for an unknown rating', () => {
    expect(ratingZone('???' as TechnicalRating, 65)).toBe(3);
  });
});
