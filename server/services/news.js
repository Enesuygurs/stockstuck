/**
 * Headlines for an asset (Yahoo Finance search feed), filtered for relevance.
 * Sentiment is a simple keyword heuristic on the headline and is labelled as such in the UI.
 */
import { escapeRegExp } from '../lib/http.js';
import { resolveAsset } from './assets.js';
import { yahooSearch } from './yahoo.js';

const POSITIVE =
  /\b(surge[sd]?|soar(s|ed)?|jump(s|ed)?|rall(y|ies|ied)|beat(s)?|upgrade[sd]?|record high|outperform(s)?|raises? (guidance|outlook)|yüksel\w*|rekor|artış)\b/i;
const NEGATIVE =
  /\b(plunge[sd]?|tumble[sd]?|slump(s|ed)?|drop(s|ped)?|fall(s|en)?|miss(es|ed)?|downgrade[sd]?|lawsuit|probe|cuts? (guidance|outlook)|düş\w*|geriledi|kayıp)\b/i;

export async function getNews(rawSymbol, { hint, limit = 8 } = {}) {
  const asset = resolveAsset(rawSymbol, { hint });
  if (!asset || asset.kind === 'TEFAS') return [];

  const db = asset.meta || {};
  const macro = ['FOREX', 'COMMODITY', 'DERIVED', 'CRYPTO'].includes(asset.kind);
  const clean = asset.symbol.replace('.IS', '');
  const query = macro ? db.shortName || db.name || asset.symbol : clean;

  const raw = await yahooSearch(query, { quotesCount: 0, newsCount: 10 });

  const nameWord = (db.name || '')
    .replace(/(Inc\.|Corp\.|Corporation|Holdings?|Co\.|Ltd\.|A\.Ş\.|Group|PLC|ETF|Trust)/gi, '')
    .trim()
    .split(/\s+/)[0];
  const nameRe = nameWord && nameWord.length > 2 ? new RegExp(`\\b${escapeRegExp(nameWord)}\\b`, 'i') : null;
  const tickerRe = new RegExp(`(^|[^A-Z0-9])${escapeRegExp(clean)}([^A-Z0-9]|$)`);

  return (raw.news || [])
    .filter((n) => {
      const tickers = Array.isArray(n.relatedTickers) ? n.relatedTickers.map((t) => String(t).toUpperCase()) : [];
      if (tickers.includes(clean) || tickers.includes(asset.symbol)) return true;
      const title = n.title || '';
      if (tickerRe.test(title)) return true;
      if (nameRe && nameRe.test(title)) return true;
      return macro || asset.kind === 'INDEX' || asset.kind === 'RATE';
    })
    .slice(0, limit)
    .map((n) => {
      const title = n.title || '';
      const pos = POSITIVE.test(title);
      const neg = NEGATIVE.test(title);
      return {
        id: n.uuid || n.link,
        title,
        publisher: n.publisher || '',
        link: n.link,
        publishedAt: n.providerPublishTime ? n.providerPublishTime * 1000 : null,
        sentiment: pos && !neg ? 'BULLISH' : neg && !pos ? 'BEARISH' : 'NEUTRAL',
      };
    });
}
