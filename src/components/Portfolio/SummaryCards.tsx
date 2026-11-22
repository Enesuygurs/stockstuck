import React from 'react';
import { ArrowDownRight, ArrowUpRight, Award, Building2, Globe, ShieldCheck, TrendingUp } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useT } from '../../i18n';
import messages from '../../i18n/locales/portfolio';
import { displaySymbol } from '../../utils/assetUrl';
import { formatPercent, formatPrice } from '../../utils/format';
import { emptyBucket, netPnl, netPnlPct, type PortfolioStats } from './portfolioMath';
import { pnlColor } from './portfolioUi';

const CARD = 'bg-[#101520] border-y border-white/[0.08] p-5 rounded-2xl flex flex-col justify-between shadow-lg';
const CARD_HEAD = 'flex items-center justify-between pb-3 border-b border-white/[0.08]';
const CARD_TITLE = 'text-xs font-sans text-slate-400 font-bold uppercase tracking-wider';
const CARD_FOOT = 'flex items-center justify-between pt-3 border-t border-white/[0.08] text-xs';

/** Hero KPI row: USD and TRY holdings, today's change, best performer. */
export const SummaryCards: React.FC<{ stats: PortfolioStats }> = ({ stats }) => {
  const { portfolio, tradeHistory, selectStock } = useApp();
  const t = useT(messages);

  const holdings = [
    {
      cur: 'USD',
      title: t('usdHoldings'),
      icon: <Globe className="w-4 h-4 text-sky-400 shrink-0" />,
      badge: 'text-sky-400 bg-sky-500/10',
    },
    {
      cur: 'TRY',
      title: t('tryHoldings'),
      icon: <Building2 className="w-4 h-4 text-emerald-400 shrink-0" />,
      badge: 'text-emerald-400 bg-emerald-500/10',
    },
  ];

  const best = stats.bestPerformer;
  const openCount = portfolio.length;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5 font-mono">
      {/* Cards 1 & 2: USD and TRY holdings (value, cost, net P&L incl. realized) */}
      {holdings.map(({ cur, title, icon, badge }) => {
        const b = stats.buckets[cur] || emptyBucket();
        const net = netPnl(b);
        const allMissing = b.positions > 0 && b.missingPrice === b.positions;
        return (
          <div key={cur} className={CARD}>
            <div className={CARD_HEAD}>
              <div className="flex items-center gap-2">
                {icon}
                <span className={CARD_TITLE}>{title}</span>
              </div>
              <span className={`text-xs font-bold px-2 py-0.5 rounded-md ${badge}`}>{cur}</span>
            </div>

            <div className="my-3">
              <div className="text-2xl sm:text-3xl font-black text-white leading-none">
                {allMissing ? '-' : formatPrice(b.value, cur, { decimals: 2 })}
              </div>
              <div className="text-xs text-slate-400 font-sans mt-1.5 leading-tight">
                {t('cost')}: {formatPrice(b.openCost, cur, { decimals: 2 })}
                {b.realized !== 0 && (
                  <>
                    {' · '}
                    {t('realized')}:{' '}
                    <span className={pnlColor(b.realized)}>{formatPrice(b.realized, cur, { decimals: 2, signed: true })}</span>
                  </>
                )}
              </div>
              {b.missingPrice > 0 && (
                <div className="text-[11px] text-amber-400 font-sans mt-1 leading-tight">
                  {t(b.missingPrice === 1 ? 'missingPriceOne' : 'missingPriceMany', { count: b.missingPrice })}
                </div>
              )}
            </div>

            <div className={CARD_FOOT}>
              <span className="font-sans text-slate-400">{t('netPnl')}:</span>
              <span className={`font-black ${pnlColor(net)}`}>
                {formatPrice(net, cur, { decimals: 2, signed: true })} ({formatPercent(netPnlPct(b))})
              </span>
            </div>
          </div>
        );
      })}

      {/* Card 3: Today's change, per currency (never adds $ and ₺ raw) */}
      <div className={CARD}>
        <div className={CARD_HEAD}>
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-amber-400 shrink-0" />
            <span className={CARD_TITLE}>{t('todayChange')}</span>
          </div>
          <span className="text-xs font-bold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-md">{t('market')}</span>
        </div>

        <DailyChange stats={stats} />

        <div className={CARD_FOOT}>
          <span className="font-sans text-slate-400">{t('openPositionsLabel')}:</span>
          <span className="font-bold text-slate-200">
            {openCount > 0
              ? t(openCount === 1 ? 'assetCountOne' : 'assetCountMany', { count: openCount })
              : tradeHistory.length > 0
                ? t('allClosed')
                : t('assetCountMany', { count: 0 })}
          </span>
        </div>
      </div>

      {/* Card 4: Top performer (ranked by % return; can be a loss) */}
      <div className={CARD}>
        <div className={CARD_HEAD}>
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className={CARD_TITLE}>{t('bestPerformer')}</span>
          </div>
          <ShieldCheck className="w-4.5 h-4.5 text-emerald-400" />
        </div>

        {best ? (
          <div className="my-3 flex items-center justify-between">
            <div>
              <div
                onClick={() => selectStock(best.symbol)}
                className="text-2xl sm:text-3xl font-black text-white font-mono hover:text-emerald-400 transition cursor-pointer"
                title={t('openSymbolDetail', { symbol: best.symbol })}
              >
                {displaySymbol(best.symbol)}
              </div>
              <div className="text-xs text-slate-400 font-sans truncate mt-1">
                {best.closed ? t('closedTrade') : best.name || displaySymbol(best.symbol)}
              </div>
            </div>

            <div className="flex flex-col items-end justify-center font-mono">
              <span className={`text-xl sm:text-2xl font-black leading-tight ${pnlColor(best.pnl)}`}>
                {formatPrice(best.pnl, best.currency, { decimals: 2, signed: true })}
              </span>
              <span className={`text-xs sm:text-sm font-bold leading-tight mt-1 ${pnlColor(best.pnlPct)}`}>
                {formatPercent(best.pnlPct)}
              </span>
            </div>
          </div>
        ) : (
          <div className="my-3 text-slate-500 text-sm font-sans">
            {openCount > 0 ? t('pricesUnavailable') : tradeHistory.length > 0 ? t('positionsClosed') : t('noPositions')}
          </div>
        )}

        <div className={CARD_FOOT}>
          <span className="font-sans text-slate-400">{t('weight')}:</span>
          <span className="font-bold text-slate-200">
            {best && best.weight !== null
              ? `${formatPercent(best.weight, { decimals: 1, signed: false })}${!stats.unifiedWeights ? ` (${best.currency})` : ''}`
              : '-'}
          </span>
        </div>
      </div>
    </div>
  );
};

/** Body of the "Today's change" card: one TRY total when every currency converts, else per currency. */
const DailyChange: React.FC<{ stats: PortfolioStats }> = ({ stats }) => {
  const t = useT(messages);
  const perCurrency = Object.entries(stats.buckets).filter(([, b]) => b.hasDaily);
  const total = stats.dailyTotalTry;
  const showTotal = perCurrency.length > 0 && total !== null;

  return (
    <div className="my-3">
      {showTotal ? (
        <div className={`text-2xl sm:text-3xl font-black flex items-center gap-1.5 leading-none ${pnlColor(total)}`}>
          {(total as number) >= 0 ? <ArrowUpRight className="w-6 h-6 stroke-[3]" /> : <ArrowDownRight className="w-6 h-6 stroke-[3]" />}
          <span>{formatPrice(total, 'TRY', { decimals: 2, signed: true })}</span>
        </div>
      ) : perCurrency.length > 0 ? (
        <div className="text-xl sm:text-2xl font-black flex flex-wrap items-center gap-x-3 gap-y-1 leading-none">
          {perCurrency.map(([cur, b]) => (
            <span key={cur} className={pnlColor(b.daily)}>
              {formatPrice(b.daily, cur, { decimals: 2, signed: true })}
            </span>
          ))}
        </div>
      ) : (
        <div className="text-2xl sm:text-3xl font-black text-slate-500 leading-none">-</div>
      )}
      <div className="text-xs text-slate-400 font-sans mt-1.5 leading-tight">
        {showTotal && perCurrency.some(([cur]) => cur !== 'TRY') ? (
          <>
            {perCurrency.map(([cur, b], i) => (
              <span key={cur}>
                {i > 0 && ' · '}
                <span className={pnlColor(b.daily)}>{formatPrice(b.daily, cur, { decimals: 2, signed: true })}</span>
              </span>
            ))}{' '}
            {t('dailyTotalNote')}
          </>
        ) : perCurrency.length > 1 ? (
          t('dailyPerCurrency')
        ) : (
          t('dailyVsPrevClose')
        )}
      </div>
    </div>
  );
};
