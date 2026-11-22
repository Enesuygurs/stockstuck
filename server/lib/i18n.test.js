import { describe, expect, it } from 'vitest';
import { STOCKS_DATABASE, MACRO_ASSETS, MARKET_INDICES } from '../data/stockDatabase.js';
import { BIST_ETFS, tefasSectorFromType } from '../data/tefasFunds.js';
import { TR_TO_EN } from '../data/translations.js';
import { appError } from './http.js';
import { translateLabels } from './localizeResponse.js';
import { languageOf, localize, MESSAGES } from './messages.js';

const hasTurkishChars = (s) => /[çğıöşüÇĞİÖŞÜ]/.test(s);

describe('data label translations', () => {
  it('cover every sector and sub-sector in the symbol lists', () => {
    const entries = [...STOCKS_DATABASE.US, ...STOCKS_DATABASE.BIST, ...STOCKS_DATABASE.FUNDS, ...BIST_ETFS];
    const labels = new Set(entries.flatMap((e) => [e.sector, e.subSector]).filter(Boolean));
    const missing = [...labels].filter((l) => !(l in TR_TO_EN));
    expect(missing).toEqual([]);
  });

  it('cover Turkish macro and index names and descriptions', () => {
    const texts = [
      ...MACRO_ASSETS.flatMap((m) => [m.name, m.shortName, m.descriptionTr]),
      ...MARKET_INDICES.flatMap((i) => [i.name, i.shortName]),
    ];
    const missing = texts.filter((t) => hasTurkishChars(t) && !(t in TR_TO_EN));
    expect(missing).toEqual([]);
  });

  it('cover every TEFAS sector label', () => {
    for (const type of ['Hisse', 'Para Piyasası', 'Kıymetli', 'Borçlanma', 'Katılım', 'Fon Sepeti', 'Serbest', 'Değişken', 'xyz']) {
      expect(TR_TO_EN).toHaveProperty([tefasSectorFromType(type)]);
    }
  });

  it('translates only known label fields and leaves proper names alone', () => {
    const out = translateLabels({
      data: [{ sector: 'Teknoloji', name: 'Türk Hava Yolları', subSector: 'Havayolu Taşımacılığı', note: 'Teknoloji' }],
    });
    expect(out.data[0]).toEqual({ sector: 'Technology', name: 'Türk Hava Yolları', subSector: 'Airlines', note: 'Teknoloji' });
  });
});

describe('API messages', () => {
  it('have both languages for every code', () => {
    for (const [code, entry] of Object.entries(MESSAGES)) {
      expect(entry.tr, code).toBeTruthy();
      expect(entry.en, code).toBeTruthy();
    }
  });

  it('render coded errors in the requested language', () => {
    const err = appError(404, 'assetNotFound', { symbol: 'XYZ' });
    expect(err.message).toBe('Varlık bulunamadı: XYZ');
    expect(localize(err.code, err.vars, 'en')).toBe('Asset not found: XYZ');
  });

  it('read the language from Accept-Language', () => {
    expect(languageOf({ headers: { 'accept-language': 'en-US,en;q=0.9' } })).toBe('en');
    expect(languageOf({ headers: { 'accept-language': 'tr' } })).toBe('tr');
    expect(languageOf({ headers: {} })).toBe('tr');
  });
});
