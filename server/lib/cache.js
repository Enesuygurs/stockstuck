/**
 * Small in-memory TTL cache with in-flight request de-duplication.
 *
 * - Concurrent callers asking for the same key share one upstream request.
 * - When a refresh fails, the last good value is returned (marked `stale: true`)
 *   instead of inventing data.
 */
export class TtlCache {
  constructor({ maxEntries = 2000 } = {}) {
    this.maxEntries = maxEntries;
    this.store = new Map();
    this.inflight = new Map();
  }

  peek(key) {
    return this.store.get(key);
  }

  set(key, value) {
    if (this.store.has(key)) this.store.delete(key);
    this.store.set(key, { value, storedAt: Date.now() });
    while (this.store.size > this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      this.store.delete(oldestKey);
    }
  }

  /**
   * @param {string} key
   * @param {number} ttlMs
   * @param {() => Promise<any>} loader
   */
  async getOrLoad(key, ttlMs, loader, { staleOnError = true } = {}) {
    const hit = this.store.get(key);
    if (hit && Date.now() - hit.storedAt < ttlMs) return hit.value;

    const pending = this.inflight.get(key);
    if (pending) return pending;

    const promise = (async () => {
      try {
        const value = await loader();
        this.set(key, value);
        return value;
      } catch (err) {
        if (staleOnError && hit) {
          const value = hit.value;
          if (value && typeof value === 'object' && !Array.isArray(value)) {
            return { ...value, stale: true };
          }
          return value;
        }
        throw err;
      } finally {
        this.inflight.delete(key);
      }
    })();

    this.inflight.set(key, promise);
    return promise;
  }
}
