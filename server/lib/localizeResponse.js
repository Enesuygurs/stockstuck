/**
 * For English requests, rewrites known Turkish data labels in JSON responses (sector,
 * sub-sector, macro names/descriptions, exchange labels) using data/translations.js.
 * Values that are not in the dictionary (company and fund names) pass through unchanged.
 * Runs at response time, so cached data stays language-neutral.
 */
import { TR_TO_EN } from '../data/translations.js';
import { languageOf } from './messages.js';

const FIELDS = new Set(['sector', 'subSector', 'exchange', 'name', 'shortName', 'longName', 'trName', 'displayName', 'descriptionTr']);

export function translateLabels(value, depth = 0) {
  if (depth > 8 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => translateLabels(v, depth + 1));
  const out = {};
  for (const [key, v] of Object.entries(value)) {
    if (typeof v === 'string' && FIELDS.has(key) && Object.prototype.hasOwnProperty.call(TR_TO_EN, v)) out[key] = TR_TO_EN[v];
    else out[key] = typeof v === 'object' ? translateLabels(v, depth + 1) : v;
  }
  return out;
}

/** Express middleware: wraps res.json for requests that prefer English. */
export function localizeResponses(req, res, next) {
  // User data (portfolio etc.) is stored as-is and must never be rewritten.
  if (languageOf(req) !== 'en' || req.path.startsWith('/user-data')) return next();
  const json = res.json.bind(res);
  res.json = (body) => json(translateLabels(body));
  next();
}
