/**
 * User-facing API messages in Turkish and English.
 * Errors carry a `code` + `vars`; the error handler renders them in the request's language
 * (from the Accept-Language header the client sends with every call).
 */
export const MESSAGES = {
  invalidSymbol: { tr: 'Geçersiz sembol: {symbol}', en: 'Invalid symbol: {symbol}' },
  symbolRequired: { tr: 'Geçerli bir sembol gönderin', en: 'Send a valid symbol' },
  assetNotFound: { tr: 'Varlık bulunamadı: {symbol}', en: 'Asset not found: {symbol}' },
  noPriceData: { tr: '{symbol} için fiyat verisi yok', en: 'No price data for {symbol}' },
  upstreamUnavailable: {
    tr: 'Veri kaynağına ulaşılamadı ({source}). Biraz sonra tekrar deneyin.',
    en: 'The data source is unavailable ({source}). Please try again shortly.',
  },
  invalidParam: { tr: 'Geçersiz parametre: {name} ({allowed})', en: 'Invalid parameter: {name} ({allowed})' },
  notEnoughHistorySignal: {
    tr: 'Sinyal için yeterli geçmiş veri yok (en az ~50 kapanış gerekir).',
    en: 'Not enough history for a signal (about 50 closes are needed).',
  },
  notEnoughHistoryTechnical: { tr: 'Teknik analiz için yeterli geçmiş veri yok', en: 'Not enough history for technical analysis' },
  notEnoughHistoryBacktest: {
    tr: 'Backtest için yeterli veri yok ({bars} bar, en az {min}).',
    en: 'Not enough data to backtest ({bars} bars, at least {min}).',
  },
  positionNotFound: { tr: 'Pozisyon bulunamadı', en: 'Position not found' },
  unknownDataKey: { tr: 'Bilinmeyen veri anahtarı: {key}', en: 'Unknown data key: {key}' },
  valueMustBeArray: { tr: 'Değer bir dizi olmalı', en: 'The value must be an array' },
  tooManyItems: { tr: 'En fazla {max} kayıt', en: 'At most {max} items' },
  unknownEndpoint: { tr: 'Bilinmeyen API uç noktası', en: 'Unknown API endpoint' },
  jsonRequired: { tr: 'Content-Type: application/json gerekli', en: 'Content-Type: application/json is required' },
  badJson: { tr: 'Geçersiz JSON gövdesi', en: 'Invalid JSON body' },
  serverError: { tr: 'Sunucu hatası', en: 'Server error' },
  llmDisabled: {
    tr: 'LLM analisti kapalı: sunucuyu ANTHROPIC_API_KEY ile başlatın (bkz. README).',
    en: 'The LLM analyst is off: start the server with ANTHROPIC_API_KEY (see README).',
  },
  llmAuth: { tr: 'LLM analisti: API anahtarı geçersiz veya yetkisiz.', en: 'LLM analyst: the API key is invalid or not authorised.' },
  llmRateLimited: {
    tr: 'LLM analisti: istek limiti aşıldı, biraz sonra tekrar deneyin.',
    en: 'LLM analyst: rate limit reached, try again shortly.',
  },
  llmRejected: { tr: 'LLM analisti isteği reddetti: {detail}', en: 'The LLM analyst rejected the request: {detail}' },
  llmConnection: { tr: 'LLM analistine bağlanılamadı (ağ / zaman aşımı).', en: 'Could not reach the LLM analyst (network / timeout).' },
  llmApiError: { tr: 'LLM analisti hatası ({status}).', en: 'LLM analyst error ({status}).' },
  llmUnexpected: { tr: 'LLM analisti beklenmeyen hata: {detail}', en: 'Unexpected LLM analyst error: {detail}' },
  llmRefusal: { tr: 'LLM analisti bu isteği yanıtlamadı (refusal).', en: 'The LLM analyst declined this request (refusal).' },
  llmTruncated: { tr: 'LLM analisti yanıtı token sınırında kesildi.', en: 'The LLM analyst response hit the token limit.' },
  llmEmpty: { tr: 'LLM analisti boş yanıt döndü.', en: 'The LLM analyst returned an empty response.' },
  llmBadJson: { tr: 'LLM analisti geçersiz JSON döndü.', en: 'The LLM analyst returned invalid JSON.' },
};

export function localize(code, vars = {}, lang = 'tr') {
  const entry = MESSAGES[code];
  if (!entry) return code;
  const template = entry[lang] ?? entry.tr;
  return template.replace(/\{(\w+)\}/g, (m, name) => (vars[name] === undefined || vars[name] === null ? m : String(vars[name])));
}

/** 'en' when the first preferred language is English, otherwise 'tr'. */
export function languageOf(req) {
  const header = String(req.headers['accept-language'] || '').toLowerCase();
  return header.startsWith('en') ? 'en' : 'tr';
}
