import type {
  AiStatus,
  AssetType,
  BacktestResult,
  ChartDataResponse,
  FundItem,
  HeatmapResponse,
  LlmAnalysis,
  MacroOverviewResponse,
  MarketIndexItem,
  NewsItem,
  ScanRow,
  SearchResultItem,
  SignalDetail,
  StockQuote,
  StrategyParams,
  TechnicalAnalysisData,
  TraderConfig,
  TraderState,
} from '../types/stock';

const API_BASE = '/api';

/** UI language sent as Accept-Language so server messages come back in the same language. */
let apiLanguage: 'tr' | 'en' = 'tr';
export function setApiLanguage(language: 'tr' | 'en') {
  apiLanguage = language;
}

/** Error carrying the server's message and HTTP status. */
export class ApiError extends Error {
  /** True when the response did not come from the API itself (e.g. the dev proxy while the server restarts). */
  transient = false;
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const isAbortError = (err: unknown) => err instanceof DOMException && err.name === 'AbortError';

interface RequestOptions {
  signal?: AbortSignal;
  method?: 'GET' | 'POST' | 'PUT';
  body?: unknown;
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const id = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(id);
      reject(new DOMException('Aborted', 'AbortError'));
    });
  });

/**
 * GET requests are retried once when the API server is briefly unreachable (starting or
 * restarting in development: the Vite proxy answers with a connection error or a 5xx without
 * a JSON body). Writes are never retried.
 */
async function request<T = any>(path: string, opts: RequestOptions = {}): Promise<T> {
  try {
    return await requestOnce<T>(path, opts);
  } catch (err) {
    const transient = err instanceof TypeError || (err instanceof ApiError && err.transient);
    if ((opts.method ?? 'GET') !== 'GET' || !transient || opts.signal?.aborted) throw err;
    await sleep(1200, opts.signal);
    return requestOnce<T>(path, opts);
  }
}

async function requestOnce<T = any>(path: string, { signal, method = 'GET', body }: RequestOptions = {}): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    signal,
    headers: {
      'Accept-Language': apiLanguage,
      ...(body !== undefined || method !== 'GET' ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : method !== 'GET' ? '{}' : undefined,
  });
  let json: any = null;
  try {
    json = await res.json();
  } catch {
    // non-JSON (proxy error page etc.)
  }
  if (!res.ok || json?.success === false) {
    const err = new ApiError(
      json?.error || (apiLanguage === 'tr' ? `İstek başarısız (${res.status})` : `Request failed (${res.status})`),
      res.status,
    );
    // No JSON body on a 5xx means the proxy answered, not our API (server not up yet).
    err.transient = json === null && res.status >= 500;
    throw err;
  }
  return json as T;
}

/** `type` lets the server disambiguate bare 3-letter codes (TEFAS fund vs. US ticker). */
const typeQuery = (type?: AssetType) => (type ? `type=${type}` : '');
const qs = (...parts: string[]) => {
  const joined = parts.filter(Boolean).join('&');
  return joined ? `?${joined}` : '';
};

export const api = {
  async getMarketOverview(signal?: AbortSignal): Promise<MarketIndexItem[]> {
    return (await request<{ data: MarketIndexItem[] }>('/market-overview', { signal })).data;
  },

  getHeatmap(market: 'US' | 'BIST' | 'FUNDS' = 'US', signal?: AbortSignal): Promise<HeatmapResponse> {
    return request<HeatmapResponse>(`/heatmap/${market}`, { signal });
  },

  async getStockQuote(symbol: string, opts: { type?: AssetType; signal?: AbortSignal } = {}): Promise<StockQuote> {
    return (await request<{ data: StockQuote }>(`/quote/${encodeURIComponent(symbol)}${qs(typeQuery(opts.type))}`, { signal: opts.signal }))
      .data;
  },

  getChartData(
    symbol: string,
    range = '1mo',
    interval = '1d',
    opts: { type?: AssetType; signal?: AbortSignal } = {},
  ): Promise<ChartDataResponse> {
    return request<ChartDataResponse>(
      `/chart/${encodeURIComponent(symbol)}${qs(`range=${range}`, `interval=${interval}`, typeQuery(opts.type))}`,
      { signal: opts.signal },
    );
  },

  async getTechnicalAnalysis(symbol: string, opts: { type?: AssetType; signal?: AbortSignal } = {}): Promise<TechnicalAnalysisData> {
    return (
      await request<{ data: TechnicalAnalysisData }>(`/technical/${encodeURIComponent(symbol)}${qs(typeQuery(opts.type))}`, {
        signal: opts.signal,
      })
    ).data;
  },

  async search(query: string, signal?: AbortSignal): Promise<SearchResultItem[]> {
    if (!query.trim()) return [];
    return (await request<{ data: SearchResultItem[] }>(`/search?q=${encodeURIComponent(query)}`, { signal })).data;
  },

  async getNews(symbol: string, opts: { type?: AssetType; signal?: AbortSignal } = {}): Promise<NewsItem[]> {
    return (await request<{ data: NewsItem[] }>(`/news/${encodeURIComponent(symbol)}${qs(typeQuery(opts.type))}`, { signal: opts.signal }))
      .data;
  },

  async getScreener(market = 'ALL', filter = 'ALL', signal?: AbortSignal): Promise<StockQuote[]> {
    return (await request<{ data: StockQuote[] }>(`/screener?market=${market}&filter=${filter}`, { signal })).data;
  },

  async getFunds(signal?: AbortSignal): Promise<FundItem[]> {
    return (await request<{ data: FundItem[] }>('/funds', { signal })).data;
  },

  async getSimilarStocks(symbol: string, opts: { type?: AssetType; signal?: AbortSignal } = {}): Promise<StockQuote[]> {
    return (
      await request<{ data: StockQuote[] }>(`/similar-stocks/${encodeURIComponent(symbol)}${qs(typeQuery(opts.type))}`, {
        signal: opts.signal,
      })
    ).data;
  },

  getMacroOverview(signal?: AbortSignal): Promise<MacroOverviewResponse> {
    return request<MacroOverviewResponse>('/macro', { signal });
  },

  // ---- User data (portfolio, trades, watchlists, alerts) stored on the API server -----
  userData: {
    async get(signal?: AbortSignal): Promise<{ data: Partial<Record<string, unknown[]>>; updatedAt: Record<string, number> }> {
      return (
        await request<{ data: { data: Partial<Record<string, unknown[]>>; updatedAt: Record<string, number> } }>('/user-data', { signal })
      ).data;
    },
    async put(key: 'portfolio' | 'trades' | 'watchlists' | 'alerts', value: unknown[]): Promise<void> {
      await request(`/user-data/${key}`, { method: 'PUT', body: { value } });
    },
  },

  // ---- AI Trading ---------------------------------------------------------------
  ai: {
    async status(signal?: AbortSignal): Promise<AiStatus> {
      return (await request<{ data: AiStatus }>('/ai/status', { signal })).data;
    },
    async signal(
      symbol: string,
      opts: { type?: AssetType; params?: Partial<StrategyParams>; signal?: AbortSignal } = {},
    ): Promise<SignalDetail> {
      const p = opts.params ? `params=${encodeURIComponent(JSON.stringify(opts.params))}` : '';
      return (
        await request<{ data: SignalDetail }>(`/ai/signal/${encodeURIComponent(symbol)}${qs(typeQuery(opts.type), p)}`, {
          signal: opts.signal,
        })
      ).data;
    },
    async scan(
      target: { universe: 'BIST' | 'US' | 'ETF' } | { symbols: string[] },
      opts: { params?: Partial<StrategyParams>; signal?: AbortSignal } = {},
    ): Promise<{ data: ScanRow[]; failed: { symbol: string; error: string }[] }> {
      const t = 'symbols' in target ? `symbols=${encodeURIComponent(target.symbols.join(','))}` : `universe=${target.universe}`;
      const p = opts.params ? `params=${encodeURIComponent(JSON.stringify(opts.params))}` : '';
      return request(`/ai/scan${qs(t, p)}`, { signal: opts.signal });
    },
    async backtest(
      body: {
        symbol: string;
        range: '1y' | '2y' | '5y' | '10y' | 'max';
        sizing?: 'full' | 'risk';
        type?: AssetType;
        params?: Partial<StrategyParams>;
      },
      signal?: AbortSignal,
    ): Promise<BacktestResult> {
      return (await request<{ data: BacktestResult }>('/ai/backtest', { method: 'POST', body, signal })).data;
    },
    async analyze(
      symbol: string,
      opts: { language?: 'tr' | 'en'; type?: AssetType; params?: Partial<StrategyParams>; signal?: AbortSignal } = {},
    ): Promise<{ symbol: string; analysis: LlmAnalysis; input: unknown }> {
      return (
        await request<{ data: { symbol: string; analysis: LlmAnalysis; input: unknown } }>(
          `/ai/analyze/${encodeURIComponent(symbol)}${qs(typeQuery(opts.type))}`,
          { method: 'POST', body: { language: opts.language, params: opts.params }, signal: opts.signal },
        )
      ).data;
    },
    trader: {
      async get(signal?: AbortSignal): Promise<TraderState> {
        return (await request<{ data: TraderState }>('/ai/trader', { signal })).data;
      },
      /** Live updates (Server-Sent Events). Returns a function that closes the stream. */
      subscribe(onState: (s: TraderState) => void, onError?: () => void): () => void {
        const source = new EventSource(`${API_BASE}/ai/trader/events`);
        source.addEventListener('state', (e) => onState(JSON.parse((e as MessageEvent).data)));
        if (onError) source.onerror = onError;
        return () => source.close();
      },
      async updateConfig(config: Partial<TraderConfig>): Promise<TraderState> {
        return (await request<{ data: TraderState }>('/ai/trader/config', { method: 'PUT', body: config })).data;
      },
      async action(action: 'start' | 'stop' | 'run' | 'reset' | 'close-all'): Promise<TraderState> {
        return (await request<{ data: TraderState }>(`/ai/trader/${action}`, { method: 'POST' })).data;
      },
      async closePosition(id: string): Promise<TraderState> {
        return (await request<{ data: TraderState }>(`/ai/trader/positions/${encodeURIComponent(id)}/close`, { method: 'POST' })).data;
      },
      async evaluate(
        symbol: string,
      ): Promise<{ state: TraderState; result: { symbol: string; action: string; score?: number; reason?: string; message?: string } }> {
        const res = await request<{ data: TraderState; result: any }>('/ai/trader/evaluate', { method: 'POST', body: { symbol } });
        return { state: res.data, result: res.result };
      },
    },
  },
};
