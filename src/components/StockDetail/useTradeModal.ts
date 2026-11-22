import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useApp } from '../../context/AppContext';
import { useT } from '../../i18n';
import messages from '../../i18n/locales/stock';
import { PortfolioPosition, StockQuote } from '../../types/stock';
import { displaySymbol } from '../../utils/assetUrl';
import { parseDecimal } from '../../utils/format';
import type { AssetFormatters } from './assetFormatters';

const SHARE_EPSILON = 1e-9;

export type TradeMode = 'BUY' | 'SELL';
export type TradeInputType = 'SHARES' | 'CASH';

interface UseTradeModalArgs {
  quote: StockQuote | null;
  currentHolding: PortfolioPosition | undefined;
  /** Asset identity; the modal closes when it changes. */
  dataKey: string;
  formatters: AssetFormatters;
}

/** Trade modal state: open/close (Escape, auto-close timer), shares <-> cash inputs, validation and execution. */
export function useTradeModal({ quote, currentHolding, dataKey, formatters }: UseTradeModalArgs) {
  const { addPosition, sellPosition } = useApp();
  const t = useT(messages);
  const { money, fmtShares } = formatters;

  const [tradeModalOpen, setTradeModalOpen] = useState<boolean>(false);
  const [tradeMode, setTradeMode] = useState<TradeMode>('BUY');
  const [tradeInputType, setTradeInputType] = useState<TradeInputType>('SHARES');
  const [sharesInput, setSharesInput] = useState<string>('10');
  const [cashInput, setCashInput] = useState<string>('');
  const [tradeSuccessMsg, setTradeSuccessMsg] = useState<string | null>(null);
  const [tradeError, setTradeError] = useState<string | null>(null);
  const closeTimerRef = useRef<number | null>(null);

  // Trade modal: clear the auto-close timer on unmount
  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);
  useEffect(() => clearCloseTimer, [clearCloseTimer]);

  const closeTradeModal = useCallback(() => {
    clearCloseTimer();
    setTradeModalOpen(false);
    setTradeSuccessMsg(null);
    setTradeError(null);
  }, [clearCloseTimer]);

  // Close the trade modal with Escape
  useEffect(() => {
    if (!tradeModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeTradeModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tradeModalOpen, closeTradeModal]);

  // Close the modal if the user navigates to another asset
  useEffect(() => {
    closeTradeModal();
  }, [dataKey, closeTradeModal]);

  // Numeric derived values
  const parsedShares = parseDecimal(sharesInput);
  const parsedCash = parseDecimal(cashInput);
  const numericShares = Number.isFinite(parsedShares) ? parsedShares : 0;
  const numericCash = Number.isFinite(parsedCash) ? parsedCash : 0;

  const exceedsHolding = tradeMode === 'SELL' && (!currentHolding || numericShares > currentHolding.shares + SHARE_EPSILON);

  // Realized / Projected PnL calculation for modal
  const sellPnlEstimate = currentHolding && quote ? (quote.price - currentHolding.avgBuyPrice) * numericShares : 0;
  const sellPnlPctEstimate =
    currentHolding && quote && currentHolding.avgBuyPrice > 0
      ? ((quote.price - currentHolding.avgBuyPrice) / currentHolding.avgBuyPrice) * 100
      : 0;

  const selectMode = (mode: TradeMode) => {
    setTradeMode(mode);
    setTradeError(null);
  };

  const handleSharesChange = (valStr: string) => {
    setSharesInput(valStr);
    setTradeError(null);
    const num = parseDecimal(valStr);
    if (Number.isFinite(num) && quote && quote.price > 0) {
      setCashInput((num * quote.price).toFixed(2));
    } else if (!valStr) {
      setCashInput('');
    }
  };

  const handleCashChange = (valStr: string) => {
    setCashInput(valStr);
    setTradeError(null);
    const num = parseDecimal(valStr);
    if (Number.isFinite(num) && quote && quote.price > 0) {
      const rawLots = num / quote.price;
      setSharesInput(Number(rawLots.toFixed(6)).toString());
    } else if (!valStr) {
      setSharesInput('');
    }
  };

  const setPresetShares = (shares: number) => {
    setSharesInput(shares.toString());
    setTradeError(null);
    if (quote && quote.price > 0) {
      setCashInput((shares * quote.price).toFixed(2));
    }
  };

  const setPresetCash = (cash: number) => {
    setCashInput(cash.toString());
    setTradeError(null);
    if (quote && quote.price > 0) {
      const rawLots = cash / quote.price;
      setSharesInput(Number(rawLots.toFixed(6)).toString());
    }
  };

  const adjustShares = (delta: number) => {
    let next = numericShares + delta;
    if (next < 0.000001) next = 0.01;
    const maxVal = tradeMode === 'SELL' && currentHolding ? currentHolding.shares : 1000000;
    const finalVal = Math.min(maxVal, Number(next.toFixed(next < 1 ? 4 : 2)));
    setPresetShares(finalVal);
  };

  const openTradeModal = (mode: TradeMode) => {
    if (!quote) return;
    clearCloseTimer();
    setTradeMode(mode);
    setTradeInputType('SHARES');
    const p = quote.price;
    if (mode === 'SELL' && currentHolding) {
      setSharesInput(currentHolding.shares.toString());
      setCashInput((currentHolding.shares * p).toFixed(2));
    } else {
      const defaultShares = p > 5000 ? 0.05 : p > 500 ? 1 : 10;
      setSharesInput(defaultShares.toString());
      setCashInput((defaultShares * p).toFixed(2));
    }
    setTradeSuccessMsg(null);
    setTradeError(null);
    setTradeModalOpen(true);
  };

  const handleExecuteTrade = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quote || numericShares <= 0 || tradeSuccessMsg) return;

    if (tradeMode === 'BUY') {
      const shares = Number(numericShares.toFixed(6));
      addPosition({
        symbol: quote.symbol,
        shares,
        avgBuyPrice: quote.price,
        buyDate: new Date().toISOString().split('T')[0],
        currency: quote.currency,
      });
      const total = money(shares * quote.price);
      setTradeSuccessMsg(t('bought', { shares: fmtShares(shares), symbol: displaySymbol(quote.symbol), total }));
    } else {
      if (exceedsHolding) {
        setTradeError(t('exceedsHolding', { shares: fmtShares(currentHolding?.shares ?? 0) }));
        return;
      }
      const res = sellPosition(quote.symbol, numericShares, quote.price);
      if (!res.success) {
        setTradeError(t('sellFailed'));
        return;
      }
      const total = money(res.soldShares * quote.price);
      setTradeSuccessMsg(t('sold', { shares: fmtShares(res.soldShares), symbol: displaySymbol(quote.symbol), total }));
    }

    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setTradeSuccessMsg(null);
      setTradeModalOpen(false);
    }, 1500);
  };

  return {
    tradeModalOpen,
    tradeMode,
    tradeInputType,
    setTradeInputType,
    sharesInput,
    cashInput,
    numericShares,
    numericCash,
    exceedsHolding,
    sellPnlEstimate,
    sellPnlPctEstimate,
    tradeSuccessMsg,
    tradeError,
    selectMode,
    handleSharesChange,
    handleCashChange,
    setPresetShares,
    setPresetCash,
    adjustShares,
    openTradeModal,
    closeTradeModal,
    handleExecuteTrade,
  };
}

export type TradeModalController = ReturnType<typeof useTradeModal>;
