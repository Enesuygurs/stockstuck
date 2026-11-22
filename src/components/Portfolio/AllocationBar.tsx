import React, { useMemo } from 'react';
import { PieChart } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useT } from '../../i18n';
import messages from '../../i18n/locales/portfolio';
import { displaySymbol } from '../../utils/assetUrl';
import { formatPercent } from '../../utils/format';
import { allocationGroups, type EnrichedPosition } from './portfolioMath';
import { ALLOCATION_COLORS } from './portfolioUi';

interface AllocationBarProps {
  /** PortfolioStats.positions (TRY-value order; defines the colours). */
  positions: EnrichedPosition[];
  unifiedWeights: boolean;
  hasUsdActivity: boolean;
  loading: boolean;
}

const weightLabel = (w: number) => formatPercent(w, { decimals: 1, signed: false });

/** Allocation bar(s) (segments sum to 100% within each bar) and the per-position weight list. */
export const AllocationBar: React.FC<AllocationBarProps> = ({ positions, unifiedWeights, hasUsdActivity, loading }) => {
  const { selectStock } = useApp();
  const t = useT(messages);
  const groups = useMemo(() => allocationGroups(positions, unifiedWeights, ALLOCATION_COLORS), [positions, unifiedWeights]);
  const noPriceLabel = loading ? '...' : t('priceUnavailable');

  return (
    <div className="xl:col-span-5 bg-[#101520] p-5 rounded-2xl shadow-lg flex flex-col gap-4">
      <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
        <div className="flex items-center gap-2">
          <PieChart className="w-5 h-5 text-sky-400" />
          <h3 className="font-bold text-base text-white">{t('allocationTitle')}</h3>
        </div>
        <span className="text-xs font-mono text-slate-400 font-semibold text-right">
          {unifiedWeights
            ? hasUsdActivity && positions.some((p) => p.currency === 'USD')
              ? t('allocationInTry')
              : t('allocationTotal')
            : t('allocationPerCurrency')}
        </span>
      </div>

      <div className="flex flex-col gap-3">
        {groups.some((g) => g.items.length > 0) ? (
          groups.map((group) => (
            <div key={group.currency ?? 'ALL'} className="flex flex-col gap-1">
              {group.currency && <span className="text-[10px] font-mono font-bold text-slate-400">{group.currency}</span>}
              <div className="w-full h-4 bg-[#141b27] rounded-full overflow-hidden flex gap-0.5 p-0.5">
                {group.items.map((item) => (
                  <div
                    key={item.symbol}
                    className="h-full rounded-full transition-all"
                    style={{ flexGrow: item.weight, flexBasis: 0, minWidth: '3px', backgroundColor: item.color }}
                    title={`${displaySymbol(item.symbol)}: ${weightLabel(item.weight)}`}
                  />
                ))}
              </div>
            </div>
          ))
        ) : (
          <div className="w-full h-4 bg-[#141b27] rounded-full" />
        )}

        {/* Position weight list */}
        <div className="grid grid-cols-2 gap-2.5 pt-1 max-h-[220px] overflow-y-auto pr-1">
          {positions.length > 0 ? (
            positions.map((pos, idx) => (
              <div
                key={pos.symbol}
                onClick={() => selectStock(pos.symbol)}
                className="bg-[#141b27] hover:bg-[#1a2334] p-2.5 rounded-xl flex items-center justify-between cursor-pointer transition"
              >
                <div className="flex items-center gap-2">
                  <div
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: ALLOCATION_COLORS[idx % ALLOCATION_COLORS.length] }}
                  />
                  <span className="font-mono font-bold text-xs text-white">{displaySymbol(pos.symbol)}</span>
                </div>
                <span className="font-mono font-black text-xs text-slate-200" title={pos.weight === null ? noPriceLabel : undefined}>
                  {pos.weight !== null ? weightLabel(pos.weight) : '-'}
                </span>
              </div>
            ))
          ) : (
            <div className="bg-[#141b27] p-2.5 rounded-xl flex items-center justify-between col-span-2">
              <span className="font-sans font-bold text-xs text-slate-400">{t('noOpenPositions')}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
