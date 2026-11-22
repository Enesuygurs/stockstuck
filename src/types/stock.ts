// ==========================================
// MARKET DATA (mirrors server/services/*)
// Values the upstream source does not provide are `null`; render them as "-".
// ==========================================
export type AssetType = 'stock' | 'fund' | 'commodity' | 'forex' | 'crypto' | 'index';
export type DataSource = 'yahoo' | 'tefas' | 'derived';

export interface StockQuote {
  symbol: string;
  shortName: string;
  longName: string;
  trName?: string;
  name?: string;
  assetType?: AssetType;
  currency: string;
  exchange: string;
  price: number;
  change: number | null;
  changePercent: number | null;
  previousClose: number | null;
  dayHigh: number | null;
  dayLow: number | null;
  fiftyTwoWeekHigh: number | null;
  fiftyTwoWeekLow: number | null;
  volume: number | null;
  /** Static reference value from the local database (approximate), or null. */
  marketCap: number | null;
  marketCapApprox?: boolean;
  timestamp: number;
  sector?: string;
  subSector?: string | null;
  category?: string;
  unit?: string;
  descriptionTr?: string;
  manager?: string | null;
  fee?: string | null;
  risk?: number | null;
  pricingType?: 'DAILY_NAV' | 'REALTIME';
  navDate?: string;
  returns?: TefasReturns;
  dataSource?: DataSource;
  /** True when the live refresh failed and the last good value is shown. */
  stale?: boolean;
}

export interface TefasReturns {
  return1w?: number | null;
  return1m: number | null;
  return3m: number | null;
  return6m: number | null;
  returnYtd: number | null;
  return1y: number | null;
  return3y: number | null;
  return5y: number | null;
  categoryRank?: string | null;
}

export interface MarketIndexItem extends StockQuote {
  displayName: string;
  market: 'US' | 'TR' | 'FX' | 'CRYPTO' | 'COMMODITY';
}

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  /** null for daily-NAV funds (TEFAS publishes no volume). */
  volume: number | null;
}

export interface ChartDataResponse {
  success: boolean;
  symbol: string;
  currency: string;
  assetType: AssetType;
  pricingType: 'DAILY_NAV' | 'REALTIME';
  dataSource: DataSource;
  previousClose: number | null;
  range: string;
  interval: string;
  candlesCount: number;
  candles: Candle[];
  meta: {
    symbol: string;
    currency: string;
    chartPreviousClose: number | null;
    previousClose: number | null;
    regularMarketPrice: number | null;
  };
}

export interface MovingAverageItem {
  name: string;
  value: number | null;
  signal: string;
  diffPercent?: number;
}

export interface PivotPoints {
  pivot: number;
  r1: number;
  r2: number;
  r3: number;
  s1: number;
  s2: number;
  s3: number;
}

export type TechnicalRating = 'GÜÇLÜ AL' | 'AL' | 'NÖTR' | 'SAT' | 'GÜÇLÜ SAT';
export type TechnicalRatingEn = 'STRONG BUY' | 'BUY' | 'NEUTRAL' | 'SELL' | 'STRONG SELL';

export interface TechnicalAnalysisData {
  /** 0-100. Bands: >=80 strong buy, >=60 buy, >40 neutral, >20 sell, else strong sell. */
  score: number;
  rating: TechnicalRating;
  ratingEn: TechnicalRatingEn;
  currentPrice: number;
  indicators: {
    rsi: { value: number | null; signal: string };
    macd: { macd: number | null; signalLine: number | null; histogram: number | null; signal: string };
    stochastic: { k: number | null; d: number | null; signal: string };
    bollingerBands: {
      upper: number | null;
      middle: number | null;
      lower: number | null;
      bandwidth: number | null;
      percentB: number | null;
    };
    atr: number | null;
    adx: number | null;
  };
  movingAverages: {
    summary: { buy: number; sell: number; neutral: number };
    list: MovingAverageItem[];
  };
  oscillators: {
    summary: { buy: number; sell: number; neutral: number };
  };
  /** null for flat daily-NAV series (high = low = close). */
  pivots: PivotPoints | null;
  outlook: {
    trend: 'UP' | 'DOWN' | 'SIDEWAYS';
    isGoldenCross: boolean | null;
    target: number;
    stopLoss: number;
    riskReward: number;
    textTr: string;
    textEn: string;
  };
}

export interface NewsItem {
  id: string;
  title: string;
  publisher: string;
  link: string;
  /** epoch ms, or null when the source gives no time */
  publishedAt: number | null;
  /** Keyword heuristic on the headline - not a model. */
  sentiment: 'BULLISH' | 'NEUTRAL' | 'BEARISH';
}

export interface HeatmapSector {
  name: string;
  totalMarketCap: number;
  stocks: StockQuote[];
}

export interface HeatmapResponse {
  success: boolean;
  market: 'US' | 'BIST' | 'FUNDS';
  totalStocks: number;
  sectors: HeatmapSector[];
  stocks: StockQuote[];
  missing: string[];
}

export interface SearchResultItem {
  symbol: string;
  name: string;
  exchange: string;
  sector: string;
  type: string;
  assetType: AssetType;
}

export interface FundItem extends StockQuote {
  name?: string;
  nav?: number;
}

export type MacroCategory = 'FOREX' | 'COMMODITY' | 'CRYPTO' | 'BONDS';

export interface MacroAssetItem extends StockQuote {
  name?: string;
  displayName: string;
  category: MacroCategory;
  unit: string;
  descriptionTr?: string;
  isHero?: boolean;
}

export interface MacroOverviewResponse {
  success: boolean;
  timestamp: number;
  heroAssets: MacroAssetItem[];
  categories: Record<MacroCategory, MacroAssetItem[]>;
  assets: MacroAssetItem[];
  /** TRY value of one unit; null when the live rate is unavailable. */
  converterRates: Record<'TRY' | 'USD' | 'EUR' | 'GBP' | 'GRAM_ALTIN' | 'BTC' | 'ETH', number | null>;
  missing: string[];
}

// ==========================================
// PORTFOLIO
// ==========================================
export interface PortfolioPosition {
  symbol: string;
  shares: number;
  avgBuyPrice: number;
  buyDate: string;
  currency: string;
}

export interface TradeHistoryItem {
  id: string;
  symbol: string;
  type: 'BUY' | 'SELL';
  shares: number;
  price: number;
  date: string;
  realizedPnl?: number;
  currency: string;
}

// ==========================================
// ALARMS & NOTIFICATIONS
// ==========================================
export type AlertFrequency = 'ONCE' | 'HOURLY' | 'DAILY' | 'ALWAYS';

export type AlertType = 'PRICE_TARGET' | 'PRICE_ABOVE' | 'PRICE_BELOW';

export interface StockAlert {
  id: string;
  symbol: string;
  name?: string;
  type?: AlertType;
  targetValue: number;
  currentValue?: number;
  initialPrice?: number;
  frequency?: AlertFrequency;
  createdAt: string;
  lastTriggered?: string;
  isActive: boolean;
  notes?: string;
  soundEnabled: boolean;
  currency?: string;
}

export interface AppNotification {
  id: string;
  alertId?: string;
  symbol: string;
  title: string;
  message: string;
  timestamp: string;
  read: boolean;
  type: 'ALERT' | 'INFO' | 'TRADE' | 'SYSTEM';
  severity?: 'success' | 'warning' | 'info' | 'error';
  targetValue?: number;
  currentValue?: number;
}

export interface WatchlistGroup {
  id: string;
  name: string;
  icon?: string;
  color?: string;
  symbols: string[];
  createdAt: string;
  isDefault?: boolean;
}

// ==========================================
// AI TRADING (mirrors server/ai/*)
// ==========================================
export interface StrategyParams {
  entryScore: number;
  exitScore: number;
  stopAtr: number;
  targetAtr: number;
  trailAtr: number;
  riskPerTradePct: number;
  maxPositionPct: number;
  commissionPct: number;
  slippagePct: number;
}

export interface SignalReason {
  impact: 'positive' | 'negative' | 'neutral';
  tr: string;
  en: string;
}

export interface QuantSignal {
  action: 'BUY' | 'SELL' | 'HOLD';
  /** -100..100 */
  score: number;
  previousScore: number | null;
  /** 0..100 */
  confidence: number;
  price: number;
  atr: number;
  atrPercent: number;
  rsi: number | null;
  adx: number | null;
  plan: { stop: number; target: number | null; riskReward: number | null; exampleShares: number };
  components: { trend: number; momentum: number; meanReversion: number };
  reasons: SignalReason[];
  asOf: number;
  bars: number;
}

export interface BacktestMetrics {
  startEquity: number;
  finalEquity: number;
  totalReturnPct: number;
  buyHoldReturnPct: number;
  cagrPct: number;
  maxDrawdownPct: number;
  buyHoldMaxDrawdownPct: number;
  sharpe: number | null;
  sortino: number | null;
  tradeCount: number;
  winRatePct: number | null;
  profitFactor: number | null;
  avgTradePct: number | null;
  bestTradePct: number | null;
  worstTradePct: number | null;
  exposurePct: number;
  costPerSidePct: number;
}

export interface BacktestTrade {
  entryTime: number;
  exitTime: number;
  entryPrice: number;
  exitPrice: number;
  shares: number;
  pnl: number;
  returnPct: number;
  bars: number;
  exitReason: 'STOP' | 'TARGET' | 'SIGNAL';
}

export interface BacktestResult {
  symbol: string;
  currency: string;
  pricingType: 'DAILY_NAV' | 'REALTIME';
  range: string;
  sizing: 'full' | 'risk';
  params: StrategyParams;
  period: { from: number; to: number; bars: number; years: number };
  metrics: BacktestMetrics;
  openPosition: { entryPrice: number; entryTime: number; shares: number; stop: number; target: number | null; markPrice: number } | null;
  trades: BacktestTrade[];
  equityCurve: { time: number; equity: number; benchmark: number }[];
}

export interface SignalDetail {
  symbol: string;
  name: string;
  currency: string;
  assetType: AssetType;
  pricingType: 'DAILY_NAV' | 'REALTIME';
  quote: StockQuote;
  signal: QuantSignal;
  backtest: { metrics: BacktestMetrics; period: BacktestResult['period'] } | null;
}

export interface ScanRow {
  symbol: string;
  name: string;
  currency: string;
  assetType: AssetType;
  price: number;
  changePercent: number | null;
  action: QuantSignal['action'];
  score: number;
  previousScore: number | null;
  confidence: number;
  components: QuantSignal['components'];
  stop: number;
  target: number | null;
  atrPercent: number;
  rsi: number | null;
  topReasons: SignalReason[];
}

export interface LlmAnalysis {
  stance: 'BULLISH' | 'NEUTRAL' | 'BEARISH';
  action: 'BUY' | 'HOLD' | 'SELL';
  confidence: number;
  timeHorizon: 'DAYS' | 'WEEKS' | 'MONTHS';
  summary: string;
  drivers: string[];
  risks: string[];
  agreesWithQuant: boolean;
  dataQuality: 'GOOD' | 'LIMITED' | 'POOR';
  model: string;
  usage: { inputTokens: number | null; outputTokens: number | null };
  generatedAt: number;
}

export interface AiStatus {
  llm: { configured: boolean; model: string; effort: string };
  defaults: StrategyParams;
  trader: { enabled: boolean; running: boolean; lastRunAt: number | null };
}

// ---- Demo AI trader (mirrors server/ai/trader.js) ----------------------------------
export type TraderTimeframe = '5m' | '15m' | '1h' | '1d';
export type TraderCurrency = 'TRY' | 'USD';
export type ExitReason = 'SIGNAL' | 'STOP' | 'TRAILING_STOP' | 'BREAKEVEN' | 'TARGET' | 'TIME' | 'AI_REVIEW' | 'MANUAL';

export interface TraderPosition {
  id: string;
  symbol: string;
  name: string;
  currency: TraderCurrency;
  shares: number;
  entryPrice: number;
  entryTime: number;
  cost: number;
  initialStop: number;
  stop: number;
  target: number | null;
  atr: number;
  highest: number;
  lastPrice: number;
  lastPriceAt: number;
  entryScore: number;
  dailyScore: number | null;
  timeframe: TraderTimeframe;
  breakEven: boolean;
  llm: { approve: boolean; confidence: number; rationale: string } | null;
  review: { action: 'HOLD' | 'CLOSE'; confidence: number; rationale: string; time: number } | null;
}

export interface TraderTrade {
  id: string;
  side: 'BUY' | 'SELL';
  symbol: string;
  currency: TraderCurrency;
  shares: number;
  price: number;
  time: number;
  reason: ExitReason;
  score?: number;
  pnl?: number;
  returnPct?: number;
  rMultiple?: number | null;
  entryPrice?: number;
  entryTime?: number;
  holdMinutes?: number;
}

export interface TraderLogEntry {
  time: number;
  type: 'BUY' | 'SELL' | 'SKIP' | 'FILTER' | 'VETO' | 'REVIEW' | 'STOP_MOVED' | 'ERROR';
  symbol?: string;
  message?: string;
  messageEn?: string;
  score?: number;
  price?: number;
  pnl?: number;
  shares?: number;
  reason?: ExitReason;
  reasons?: { tr: string; en: string }[];
}

export interface TraderConfig {
  timeframe: TraderTimeframe;
  intervalSeconds: number;
  universe: string[];
  maxOpenPositions: number;
  cooldownMinutes: number;
  startingCash: Record<TraderCurrency, number>;
  risk: { dailyLossLimitPct: number; maxHoldMinutes: number; breakEvenAtR: number };
  trendFilter: { enabled: boolean; minDailyScore: number };
  llm: { confirmEntries: boolean; reviewPositions: boolean; reviewEveryMinutes: number };
  params: StrategyParams;
}

export interface TraderSignalInfo {
  action?: QuantSignal['action'];
  score?: number;
  confidence?: number;
  price?: number;
  currency?: string;
  barTime?: number;
  marketOpen?: boolean;
  reasons?: { tr: string; en: string }[];
  error?: string;
  updatedAt: number;
}

export interface TraderState {
  enabled: boolean;
  running: boolean;
  nextRunAt: number | null;
  config: TraderConfig;
  accounts: Record<TraderCurrency, { cash: number; dayStartEquity: number; day: string }>;
  positions: TraderPosition[];
  trades: TraderTrade[];
  log: TraderLogEntry[];
  equityHistory: { time: number; TRY: number; USD: number }[];
  lastSignals: Record<string, TraderSignalInfo>;
  lastRunAt: number | null;
  lastError: string | null;
  createdAt: number;
  llm: AiStatus['llm'];
  serverTime: number;
}
