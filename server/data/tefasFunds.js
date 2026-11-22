/**
 * Curated TEFAS fund codes shown on the Funds page and the FUNDS heatmap.
 *
 * Only the codes live here. Titles, fund type, risk value and period returns are
 * fetched live from TEFAS (see services/tefas.js), so nothing in this file can go
 * stale or drift from the official data.
 */
export const TEFAS_FEATURED_CODES = [
  // Tera / Pusula / Pardus / Tacirler
  'THF',
  'TP2',
  'TLY',
  'TRJ',
  'TLV',
  'PBR',
  'PRY',
  'PHE',
  'PYR',
  'PPH',
  'AC4',
  'TCD',
  'TCG',
  // Marmara Capital / Hedef / İstanbul Portföy
  'MAC',
  'NNF',
  'HVT',
  'HKH',
  'IIH',
  'IPB',
  'IVY',
  // Ak Portföy
  'AFT',
  'AFA',
  'AFO',
  'GUM',
  'BIO',
  'BUY',
  'AYR',
  // İş Portföy
  'TI3',
  'TI2',
  'TI1',
  'TI4',
  'TTE',
  'TTA',
  'TAU',
  'IDH',
  'IKP',
  'IPV',
  // Garanti BBVA / Yapı Kredi / Ziraat
  'GBG',
  'GMR',
  'GGK',
  'GBV',
  'YAS',
  'YAY',
  'YZH',
  'YKT',
  'YBE',
  // Deniz / Kuveyt Türk / Azimut / Fiba / Neo / Nurol / Gedik / Strateji / Osmanlı / Oyak
  'DBH',
  'DMG',
  'KZL',
  'KUB',
  'PPZ',
  'FIL',
  'NVB',
  'NRC',
  'GSP',
  'ST1',
  'OKD',
  'OTJ',
];

/**
 * Exchange-traded funds listed on Borsa İstanbul (BYF). They trade intraday like
 * stocks, so they are priced from the exchange feed, not from TEFAS NAVs.
 */
export const BIST_ETFS = [
  {
    symbol: 'GLDTR.IS',
    name: 'QNB Portföy Altın Katılım BYF',
    trName: 'Altın BYF (GLDTR)',
    sector: 'BIST Borsa Yatırım Fonları',
    subSector: 'Altın',
    exchange: 'BIST',
    currency: 'TRY',
    category: 'ETF',
  },
  {
    symbol: 'USDTR.IS',
    name: 'QNB Portföy ABD Doları BYF',
    trName: 'ABD Doları BYF (USDTR)',
    sector: 'BIST Borsa Yatırım Fonları',
    subSector: 'Döviz',
    exchange: 'BIST',
    currency: 'TRY',
    category: 'ETF',
  },
  {
    symbol: 'ZPX30.IS',
    name: 'Ziraat Portföy BIST 30 BYF',
    trName: 'BIST 30 BYF (ZPX30)',
    sector: 'BIST Borsa Yatırım Fonları',
    subSector: 'BIST 30 Endeks',
    exchange: 'BIST',
    currency: 'TRY',
    category: 'ETF',
  },
];

/**
 * Maps the official TEFAS umbrella type (fonTurAciklama) to the sector labels the UI filters on.
 */
export function tefasSectorFromType(fundType = '') {
  const t = fundType.toLocaleLowerCase('tr-TR');
  if (t.includes('hisse')) return 'TEFAS - Hisse Senedi';
  if (t.includes('para piyasası')) return 'TEFAS - Para Piyasası';
  if (t.includes('kıymetli')) return 'TEFAS - Kıymetli Maden';
  if (t.includes('borçlanma')) return 'TEFAS - Borçlanma Araçları';
  if (t.includes('katılım')) return 'TEFAS - Katılım';
  if (t.includes('fon sepeti')) return 'TEFAS - Fon Sepeti';
  if (t.includes('serbest')) return 'TEFAS - Serbest';
  if (t.includes('değişken') || t.includes('karma')) return 'TEFAS - Değişken / Karma';
  return 'TEFAS - Diğer';
}

/**
 * Best-effort management company name from the official fund title.
 */
export function tefasManagerFromTitle(title = '') {
  const upper = title.toLocaleUpperCase('tr-TR');
  const idx = upper.indexOf('PORTFÖY');
  if (idx > 0) {
    const name = title.slice(0, idx + 'PORTFÖY'.length);
    return name
      .toLocaleLowerCase('tr-TR')
      .split(/\s+/)
      .map((w) => w.charAt(0).toLocaleUpperCase('tr-TR') + w.slice(1))
      .join(' ');
  }
  return null;
}
