import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { api, isAbortError } from '../../services/api';
import type { AssetType, PortfolioPosition, SearchResultItem, StockQuote } from '../../types/stock';
import { inferCurrency, parseDecimal } from '../../utils/format';
import { currencyOf, todayStr, validPrice } from './portfolioMath';
import { defaultOrderShares, orderShares, validateTrade, type TradeInputType, type TradeMode, type TradeValidation } from './tradeOrder';

const DEFAULT_SYMBOL = 'NVDA';
const AUTO_CLOSE_MS = 1200;

/** Any problem shown under the form: a live validation result or a submit-time failure. */
export type TradeIssue = TradeValidation | { code: 'needVerifiedAsset' } | { code: 'noPosition' } | { code: 'saleFailed' };

export interface TradeSuccess {
  mode: TradeMode;
  symbol: string;
  shares: number;
  total: number;
  currency: string;
  /** Only for sales. */
  realizedPnl?: number;
}

export interface TradeFormOptions {
  /** Asset to trade; empty opens a blank buy form. */
  initialSymbol?: string;
  initialMode: TradeMode;
  /** Last known quote of a symbol, used only to prefill the price. */
  knownQuote: (symbol: string) => StockQuote | undefined;
  /** Must be stable (useCallback); called on Escape, backdrop click, close button and after a successful save. */
  onClose: () => void;
}

/**
 * State and behaviour of the buy/sell form. The form is mounted only while open, so every open starts fresh.
 * The symbol is validated against its own live quote; the canonical symbol and currency come from that quote.
 */
export function useTradeForm({ initialSymbol, initialMode, knownQuote, onClose }: TradeFormOptions) {
  const { getPosition, addPosition, sellPosition } = useApp();

  const [initial] = useState(() => {
    const pos = initialSymbol ? getPosition(initialSymbol) : undefined;
    if (!initialSymbol)
      return { mode: initialMode === 'SELL' ? ('BUY' as TradeMode) : initialMode, symbol: DEFAULT_SYMBOL, price: '', shares: '10' };
    const q = knownQuote(initialSymbol);
    const p = q && validPrice(q.price) ? q.price : null;
    return {
      mode: initialMode === 'SELL' && !pos ? ('BUY' as TradeMode) : initialMode,
      symbol: initialSymbol.toUpperCase(),
      price: p !== null ? String(p) : '',
      shares: initialMode === 'SELL' && pos ? String(pos.shares) : String(defaultOrderShares(p)),
    };
  });

  const [mode, setModeState] = useState<TradeMode>(initial.mode);
  const [inputType, setInputType] = useState<TradeInputType>('SHARES');
  const [symbol, setSymbol] = useState(initial.symbol);
  /** Asset type hint from a picked search result (disambiguates TEFAS codes vs. US tickers). */
  const [assetType, setAssetType] = useState<AssetType | undefined>(undefined);
  const [sharesInput, setSharesInputState] = useState(initial.shares);
  const [cashInput, setCashInputState] = useState('');
  /** Raw text of the price input; parsed with parseDecimal on use. */
  const [priceInput, setPriceInput] = useState(initial.price);
  const [date, setDateState] = useState(todayStr);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResultItem[]>([]);
  const [success, setSuccess] = useState<TradeSuccess | null>(null);
  const [error, setError] = useState<TradeIssue | null>(null);
  const priceTouchedRef = useRef(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Symbol verification
  const [isValidating, setIsValidating] = useState(false);
  const [validated, setValidated] = useState<boolean | null>(null);
  /** Quote of the selected symbol (canonical symbol + currency come from here). */
  const [quote, setQuote] = useState<StockQuote | null>(null);
  /** Symbol whose lookup failed (for the error text). */
  const [notFoundSymbol, setNotFoundSymbol] = useState<string | null>(null);

  // ---- Autocomplete search ----
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await api.search(searchQuery, ctrl.signal);
        if (!ctrl.signal.aborted) setSearchResults(res);
      } catch (e) {
        if (!isAbortError(e) && !ctrl.signal.aborted) setSearchResults([]);
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [searchQuery]);

  // ---- Real-time symbol validation (fetches the selected symbol's own quote) ----
  useEffect(() => {
    const sym = symbol.trim().toUpperCase();
    setQuote(null);
    if (!sym) {
      setValidated(null);
      setNotFoundSymbol(null);
      setIsValidating(false);
      return;
    }

    const ctrl = new AbortController();
    setIsValidating(true);
    setValidated(null);
    setNotFoundSymbol(null);

    const timer = setTimeout(async () => {
      let q: StockQuote | null = null;
      try {
        q = await api.getStockQuote(sym, { type: assetType, signal: ctrl.signal });
      } catch (e) {
        if (isAbortError(e) || ctrl.signal.aborted) return;
        // Bare BIST ticker typed without the suffix (THYAO -> THYAO.IS)
        if (!assetType && !/[.^=-]/.test(sym)) {
          try {
            q = await api.getStockQuote(`${sym}.IS`, { signal: ctrl.signal });
          } catch (e2) {
            if (isAbortError(e2) || ctrl.signal.aborted) return;
            q = null;
          }
        }
      }
      if (ctrl.signal.aborted) return;

      if (q && validPrice(q.price)) {
        setQuote(q);
        setValidated(true);
        setNotFoundSymbol(null);
        // Prefill only from this symbol's own quote, and only if the user has not typed a price.
        if (!priceTouchedRef.current) setPriceInput(String(q.price));
      } else {
        setValidated(false);
        setNotFoundSymbol(sym);
      }
      setIsValidating(false);
    }, 350);

    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [symbol, assetType]);

  // ---- Closing ----
  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  useEffect(() => clearCloseTimer, [clearCloseTimer]);

  const close = useCallback(() => {
    clearCloseTimer();
    onClose();
  }, [clearCloseTimer, onClose]);

  // Escape closes the form; body scroll is locked while it is open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [close]);

  // ---- Derived values ----
  const lookupSymbol = quote?.symbol || symbol.trim().toUpperCase();
  const position: PortfolioPosition | undefined = lookupSymbol ? getPosition(lookupSymbol) : undefined;
  const currency = quote?.currency || position?.currency || inferCurrency(lookupSymbol || 'X');
  const price = parseDecimal(priceInput);
  const priceValid = validPrice(price);
  // The active input is the source of truth; the other quantity is derived from the price.
  const shares = orderShares(inputType, parseDecimal(sharesInput), parseDecimal(cashInput), price);
  const total = priceValid && shares > 0 ? shares * price : null;
  // While the symbol is being checked (or is invalid) that state has its own UI.
  const validation = isValidating || validated !== true ? null : validateTrade({ mode, position, price, shares, date });
  const canSubmit = validated === true && !isValidating && quote !== null && validation === null;

  // ---- Handlers ----
  const setMode = (m: TradeMode) => {
    setModeState(m);
    setError(null);
  };

  const switchInputType = (type: TradeInputType) => {
    if (type === inputType) return;
    // Seed the newly active input from the current quantities so nothing jumps.
    if (type === 'CASH') setCashInputState(total !== null ? total.toFixed(2) : '');
    else setSharesInputState(shares > 0 ? String(shares) : '');
    setInputType(type);
  };

  const setSharesInput = (value: string) => {
    setSharesInputState(value);
    setError(null);
  };

  const setCashInput = (value: string) => {
    setCashInputState(value);
    setError(null);
  };

  const setDate = (value: string) => {
    setDateState(value);
    setError(null);
  };

  const changeSymbol = (raw: string) => {
    setSymbol(raw.toUpperCase());
    setAssetType(undefined);
    setSearchQuery(raw);
    // A new symbol must never inherit the previous symbol's price.
    priceTouchedRef.current = false;
    setPriceInput('');
    setError(null);
  };

  const pickSearchResult = (r: SearchResultItem) => {
    setSymbol(r.symbol.toUpperCase());
    setAssetType(r.assetType);
    priceTouchedRef.current = false;
    setPriceInput('');
    setError(null);
    setSearchResults([]);
    setSearchQuery('');
  };

  const changePrice = (raw: string) => {
    priceTouchedRef.current = true;
    setPriceInput(raw);
    setError(null);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (success) return;
    if (validated !== true || isValidating || !quote) {
      setError({ code: 'needVerifiedAsset' });
      return;
    }
    if (validation) {
      setError(validation);
      return;
    }

    const qty = Number(shares.toFixed(6));
    if (mode === 'BUY') {
      // Store the canonical symbol and currency reported by the server (e.g. THYAO -> THYAO.IS, TRY).
      const sym = quote.symbol.toUpperCase();
      const cur = quote.currency || inferCurrency(sym);
      addPosition({ symbol: sym, shares: qty, avgBuyPrice: price, buyDate: date, currency: cur });
      setSuccess({ mode, symbol: sym, shares: qty, total: qty * price, currency: cur });
    } else {
      if (!position) {
        setError({ code: 'noPosition' });
        return;
      }
      const res = sellPosition(position.symbol, qty, price, date);
      if (!res.success) {
        setError({ code: 'saleFailed' });
        return;
      }
      setSuccess({
        mode,
        symbol: position.symbol,
        shares: res.soldShares,
        total: res.soldShares * price,
        currency: currencyOf(position),
        realizedPnl: res.realizedPnl,
      });
    }

    clearCloseTimer();
    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = null;
      onClose();
    }, AUTO_CLOSE_MS);
  };

  return {
    mode,
    setMode,
    inputType,
    switchInputType,
    symbol,
    changeSymbol,
    searchResults,
    pickSearchResult,
    sharesInput,
    setSharesInput,
    cashInput,
    setCashInput,
    priceInput,
    changePrice,
    date,
    setDate,
    isValidating,
    validated,
    quote,
    notFoundSymbol,
    position,
    currency,
    price,
    priceValid,
    shares,
    total,
    validation,
    error,
    success,
    canSubmit,
    submit,
    close,
  };
}

export type TradeForm = ReturnType<typeof useTradeForm>;
