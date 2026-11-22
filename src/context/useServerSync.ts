import { useEffect, useRef, useState } from 'react';
import { api } from '../services/api';

export type SyncKey = 'portfolio' | 'trades' | 'watchlists' | 'alerts';
export type SyncStatus = 'local' | 'synced' | 'error';

type Collections = Record<SyncKey, unknown[]>;
type Setters = Record<SyncKey, (value: any[]) => void>;

const KEYS: SyncKey[] = ['portfolio', 'trades', 'watchlists', 'alerts'];

/**
 * Keeps the user's collections in sync with the API server (server/data/runtime/user-data.json).
 *
 * - On start the server copy wins when it exists (so another browser sees the same data);
 *   when the server has nothing yet, the local (localStorage) copy is uploaded once.
 * - Afterwards every change is saved to the server with a short debounce.
 * - If the server is unreachable the app keeps working from localStorage (status 'error').
 */
export function useServerSync(values: Collections, setters: Setters): SyncStatus {
  const [status, setStatus] = useState<SyncStatus>('local');
  const ready = useRef(false);
  const lastSynced = useRef<Partial<Record<SyncKey, string>>>({});
  const timers = useRef<Partial<Record<SyncKey, number>>>({});
  const settersRef = useRef(setters);
  settersRef.current = setters;
  const valuesRef = useRef(values);
  valuesRef.current = values;

  // Initial load / one-time migration.
  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      try {
        const remote = await api.userData.get(ctrl.signal);
        for (const key of KEYS) {
          const serverValue = remote.data[key];
          const local = valuesRef.current[key];
          if (Array.isArray(serverValue)) {
            lastSynced.current[key] = JSON.stringify(serverValue);
            if (JSON.stringify(local) !== lastSynced.current[key]) settersRef.current[key](serverValue);
          } else if (local.length > 0) {
            await api.userData.put(key, local);
            lastSynced.current[key] = JSON.stringify(local);
          } else {
            lastSynced.current[key] = JSON.stringify(local);
          }
        }
        ready.current = true;
        setStatus('synced');
      } catch (err) {
        if (!ctrl.signal.aborted) setStatus('error');
      }
    })();
    return () => ctrl.abort();
  }, []);

  // Debounced saves after the initial sync.
  const serialized = KEYS.map((k) => JSON.stringify(values[k]));
  useEffect(() => {
    if (!ready.current) return;
    KEYS.forEach((key, i) => {
      const json = serialized[i];
      if (json === lastSynced.current[key]) return;
      window.clearTimeout(timers.current[key]);
      timers.current[key] = window.setTimeout(async () => {
        try {
          await api.userData.put(key, JSON.parse(json));
          lastSynced.current[key] = json;
          setStatus('synced');
        } catch {
          setStatus('error');
        }
      }, 600);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, serialized);

  useEffect(() => () => KEYS.forEach((k) => window.clearTimeout(timers.current[k])), []);

  return status;
}
