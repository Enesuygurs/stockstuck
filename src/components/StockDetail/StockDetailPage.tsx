import React from 'react';
import { useLocation } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import { useT } from '../../i18n';
import common from '../../i18n/locales/common';
import messages from '../../i18n/locales/stock';
import { parseAssetRoute, displaySymbol } from '../../utils/assetUrl';
import { StockChart } from './StockChart';
import { TechnicalGauge } from './TechnicalGauge';
import { KeyStats } from './KeyStats';
import { NewsFeed } from './NewsFeed';
import { SimilarStocks } from './SimilarStocks';
import { AiSignalCard } from '../AI/AiSignalCard';
import { AssetHeader } from './AssetHeader';
import { AssetTradeModal } from './AssetTradeModal';
import { assetFormatters } from './assetFormatters';
import { useAssetData } from './useAssetData';
import { useTradeModal } from './useTradeModal';
import { AlertTriangle, RotateCcw } from 'lucide-react';

export const StockDetailPage: React.FC = () => {
  const location = useLocation();
  const { selectedStockSymbol, language, getPosition } = useApp();
  const t = useT(messages);
  const tc = useT(common);

  // `/fund/AFT` -> { type: 'fund', symbol: 'AFT.IS' }; `/stock/TTE` -> TotalEnergies.
  const route = parseAssetRoute(location.pathname);
  const routeType = route?.type;
  const apiSymbol = route?.symbol || (selectedStockSymbol || 'NVDA').toUpperCase();

  const { dataKey, quote, quoteError, technicals, techError, loading, techLoading, timeframePerf, setTimeframePerf, retry } = useAssetData(
    apiSymbol,
    routeType,
  );

  const currentHolding = getPosition(apiSymbol);

  const isFund = quote?.pricingType === 'DAILY_NAV';
  const isTefas = quote?.category === 'TEFAS' || quote?.exchange === 'TEFAS' || isFund;
  const formatters = assetFormatters(quote?.currency, isFund, language);

  const trade = useTradeModal({ quote, currentHolding, dataKey, formatters });

  const showError = !quote && !!quoteError;
  const errorTitle = quoteError?.notFound ? t('assetNotFound') : t('dataUnavailable');

  return (
    <div className="w-full max-w-[1720px] mx-auto px-4 sm:px-6 py-6 flex flex-col gap-5">
      {/* Main Stock Header Hero */}
      <AssetHeader
        apiSymbol={apiSymbol}
        quote={quote}
        showError={showError}
        errorTitle={errorTitle}
        timeframePerf={timeframePerf}
        currentHolding={currentHolding}
        isFund={isFund}
        formatters={formatters}
        onTrade={trade.openTradeModal}
      />

      {showError ? (
        /* Quote failed: no chart / stats for an asset we could not load */
        <div className="bg-[#101520] rounded-2xl p-8 flex flex-col items-center justify-center gap-3 text-center shadow-lg">
          <AlertTriangle className="w-8 h-8 text-amber-400" />
          <h2 className="text-base font-bold text-white">{errorTitle}</h2>
          <p className="text-sm text-slate-400 max-w-lg">
            {quoteError?.notFound ? t('notFoundDetail', { symbol: displaySymbol(apiSymbol) }) : quoteError?.message}
          </p>
          {!quoteError?.notFound && (
            <button
              onClick={retry}
              className="mt-1 h-9 px-4 rounded-xl bg-[#182030] hover:bg-[#222d42] text-slate-200 hover:text-white text-sm font-bold flex items-center gap-2 transition"
            >
              <RotateCcw className="w-4 h-4" />
              {tc('retry')}
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Grid: Chart (8 cols) / Signals & Indicators (4 cols) */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            {/* Left Column: Chart & Key Stats */}
            <div className="xl:col-span-8 flex flex-col gap-5">
              <StockChart symbol={apiSymbol} type={routeType} currency={quote?.currency} onPerformanceChange={setTimeframePerf} />
              <KeyStats quote={quote} loading={loading} />
            </div>

            {/* Right Column: AI signal, technical gauge & news */}
            <div className="xl:col-span-4 flex flex-col gap-5">
              <AiSignalCard symbol={apiSymbol} type={routeType} />
              <TechnicalGauge data={technicals} loading={techLoading} error={techError} currency={quote?.currency} isFund={isFund} />
              {quote && !isTefas && <NewsFeed symbol={apiSymbol} type={routeType} />}
            </div>
          </div>

          {/* Same-sector / similar assets */}
          <SimilarStocks currentSymbol={apiSymbol} type={routeType} />
        </>
      )}

      {/* Trade Execution Modal (BUY & SELL with fractional & cash amount support) */}
      {trade.tradeModalOpen && quote && (
        <AssetTradeModal trade={trade} quote={quote} currentHolding={currentHolding} isFund={isFund} formatters={formatters} />
      )}
    </div>
  );
};
