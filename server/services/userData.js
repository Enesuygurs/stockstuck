/**
 * Server-side storage for the user's own data (portfolio, trade history, watchlists, alerts),
 * so it survives clearing the browser and is shared across devices that use this server.
 * Stored as JSON in server/data/runtime/user-data.json (git-ignored).
 */
import { loadJson, saveJson } from '../ai/store.js';
import { appError } from '../lib/http.js';

const FILE = 'user-data.json';

/** Allowed keys and a size guard each. */
export const USER_DATA_KEYS = {
  portfolio: { maxItems: 1000 },
  trades: { maxItems: 10000 },
  watchlists: { maxItems: 50 },
  alerts: { maxItems: 500 },
};

let cache = null;

async function load() {
  if (!cache) cache = (await loadJson(FILE, null)) || { version: 1, updatedAt: {}, data: {} };
  return cache;
}

export async function getUserData() {
  const store = await load();
  return { data: store.data, updatedAt: store.updatedAt };
}

export async function setUserData(key, value) {
  const rule = USER_DATA_KEYS[key];
  if (!rule) throw appError(400, 'unknownDataKey', { key });
  if (!Array.isArray(value)) throw appError(400, 'valueMustBeArray');
  if (value.length > rule.maxItems) throw appError(413, 'tooManyItems', { max: rule.maxItems });
  const store = await load();
  store.data[key] = value;
  store.updatedAt[key] = Date.now();
  await saveJson(FILE, store);
  return { key, updatedAt: store.updatedAt[key] };
}
