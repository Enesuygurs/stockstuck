import { describe, expect, it, vi } from 'vitest';
import { TtlCache } from './cache.js';
import { createLimiter, escapeRegExp, priceDecimals, round } from './http.js';

describe('TtlCache', () => {
  it('shares one in-flight request between concurrent callers', async () => {
    const cache = new TtlCache();
    const loader = vi.fn(async () => ({ value: 1 }));
    const [a, b] = await Promise.all([cache.getOrLoad('k', 1000, loader), cache.getOrLoad('k', 1000, loader)]);
    expect(loader).toHaveBeenCalledOnce();
    expect(a).toBe(b);
  });

  it('returns the last good value marked stale when a refresh fails', async () => {
    const cache = new TtlCache();
    await cache.getOrLoad('k', 0, async () => ({ price: 10 }));
    const value = await cache.getOrLoad('k', 0, async () => {
      throw new Error('down');
    });
    expect(value).toEqual({ price: 10, stale: true });
  });

  it('rethrows when there is no previous value', async () => {
    const cache = new TtlCache();
    await expect(cache.getOrLoad('k', 0, async () => Promise.reject(new Error('down')))).rejects.toThrow('down');
  });

  it('evicts the oldest entries beyond maxEntries', () => {
    const cache = new TtlCache({ maxEntries: 2 });
    cache.set('a', 1);
    cache.set('b', 2);
    cache.set('c', 3);
    expect(cache.peek('a')).toBeUndefined();
    expect(cache.peek('c').value).toBe(3);
  });
});

describe('createLimiter', () => {
  it('never runs more tasks than the limit at once', async () => {
    const limit = createLimiter(2);
    let active = 0;
    let peak = 0;
    const task = () =>
      limit(async () => {
        active++;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 5));
        active--;
      });
    await Promise.all(Array.from({ length: 8 }, task));
    expect(peak).toBe(2);
  });
});

describe('helpers', () => {
  it('rounds and chooses price decimals', () => {
    expect(round(1.23456, 2)).toBe(1.23);
    expect(round(NaN)).toBeNull();
    expect(priceDecimals(0.85)).toBe(6);
    expect(priceDecimals(5)).toBe(4);
    expect(priceDecimals(250)).toBe(2);
    expect(priceDecimals(1.2, { isForex: true })).toBe(4);
  });

  it('escapes regular expression characters', () => {
    expect(new RegExp(escapeRegExp('BRK.B (x)')).test('BRK.B (x)')).toBe(true);
  });
});
