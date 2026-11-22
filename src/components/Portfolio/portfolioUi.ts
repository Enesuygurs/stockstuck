/** Presentation helpers shared by the portfolio components (no React state). */
import type { Language } from '../../i18n';
import { formatDate, formatNumber } from '../../utils/format';

/** Allocation colours, assigned in the order of PortfolioStats.positions. */
export const ALLOCATION_COLORS = [
  '#10b981', // Emerald
  '#38bdf8', // Sky
  '#f59e0b', // Amber
  '#a855f7', // Purple
  '#f43f5e', // Rose
  '#06b6d4', // Cyan
  '#ec4899', // Pink
  '#84cc16', // Lime
] as const;

export const pnlColor = (v: number | null | undefined): string =>
  v === null || v === undefined ? 'text-slate-400' : v >= 0 ? 'text-emerald-400' : 'text-rose-400';

/** Share quantity in the UI language: up to 6 decimals and never abbreviated (formatCompact would turn 1500 into 1.5K). */
export const formatShares = (n: number, language: Language): string => formatNumber(n, language, { maximumFractionDigits: 6 });

/** Day + short month for chart axes, where formatDate (with the year) would not fit. */
export const formatShortDate = (ms: number, language: Language): string => formatDate(ms, language, false, { short: true });
