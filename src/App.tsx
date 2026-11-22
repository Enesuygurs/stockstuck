import React, { lazy, Suspense } from 'react';
import { Link, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useApp } from './context/AppContext';
import { useT } from './i18n';
import common from './i18n/locales/common';
import nav from './i18n/locales/nav';
import { Navbar } from './components/Navbar';
import { MarketRibbon } from './components/MarketRibbon';
import { SearchModal } from './components/SearchModal';
import { NotificationToast } from './components/Notifications/NotificationToast';
import { NotificationsDrawer } from './components/Notifications/NotificationsDrawer';

// Pages are split into separate chunks and loaded on first visit.
const HeatmapView = lazy(() => import('./components/Heatmap/HeatmapView').then((m) => ({ default: m.HeatmapView })));
const StockDetailPage = lazy(() => import('./components/StockDetail/StockDetailPage').then((m) => ({ default: m.StockDetailPage })));
const ScreenerView = lazy(() => import('./components/Screener/ScreenerView').then((m) => ({ default: m.ScreenerView })));
const CompareView = lazy(() => import('./components/Compare/CompareView').then((m) => ({ default: m.CompareView })));
const PortfolioView = lazy(() => import('./components/Portfolio/PortfolioView').then((m) => ({ default: m.PortfolioView })));
const FundsView = lazy(() => import('./components/Funds/FundsView').then((m) => ({ default: m.FundsView })));
const MacroView = lazy(() => import('./components/Macro/MacroView').then((m) => ({ default: m.MacroView })));
const AiTradingView = lazy(() => import('./components/AI/AiTradingView').then((m) => ({ default: m.AiTradingView })));

const ASSET_ROUTES = [
  'fund',
  'commodity',
  'forex',
  'crypto',
  'index',
  'stock',
  'asset',
  'fon',
  'emtia',
  'doviz',
  'kripto',
  'endeks',
  'hisse',
  'varlik',
];

const NotFoundView: React.FC = () => {
  const t = useT(common);
  return (
    <div className="flex flex-col items-center justify-center min-h-[500px] text-center px-4">
      <div className="w-16 h-16 rounded-2xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-400 font-mono font-black text-2xl mb-4 shadow-lg">
        404
      </div>
      <h2 className="text-xl sm:text-2xl font-black text-white mb-2">{t('notFoundTitle')}</h2>
      <p className="text-slate-400 text-sm max-w-md mb-6">{t('notFoundText')}</p>
      <Link
        to="/"
        className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm transition shadow-md shadow-emerald-500/20"
      >
        {t('backHome')}
      </Link>
    </div>
  );
};

const PageFallback: React.FC = () => {
  const t = useT(nav);
  return (
    <div className="flex items-center justify-center gap-2 py-24 text-sm text-slate-400">
      <Loader2 className="w-5 h-5 animate-spin" /> {t('pageLoading')}
    </div>
  );
};

export const App: React.FC = () => {
  const { syncStatus } = useApp();
  const t = useT(common);

  return (
    <div className="min-h-screen bg-[#0b0e14] text-slate-200 flex flex-col font-sans">
      <MarketRibbon />
      <Navbar />

      <SearchModal />
      <NotificationsDrawer />
      <NotificationToast />

      <main className="flex-1 pb-10">
        <Suspense fallback={<PageFallback />}>
          <Routes>
            <Route path="/" element={<HeatmapView />} />
            <Route path="/heatmap" element={<HeatmapView />} />
            <Route path="/macro" element={<MacroView />} />
            <Route path="/funds" element={<FundsView />} />
            <Route path="/screener" element={<ScreenerView />} />
            <Route path="/compare" element={<CompareView />} />
            <Route path="/portfolio" element={<PortfolioView />} />
            <Route path="/ai" element={<AiTradingView />} />
            <Route path="/ai-trading" element={<AiTradingView />} />

            {/* Asset pages (English + legacy Turkish paths) */}
            {ASSET_ROUTES.map((prefix) => (
              <Route key={prefix} path={`/${prefix}/:symbol`} element={<StockDetailPage />} />
            ))}

            {/* Legacy Turkish page aliases */}
            <Route path="/fonlar" element={<FundsView />} />
            <Route path="/tarama" element={<ScreenerView />} />
            <Route path="/karsilastir" element={<CompareView />} />
            <Route path="/portfoy" element={<PortfolioView />} />

            <Route path="*" element={<NotFoundView />} />
          </Routes>
        </Suspense>
      </main>

      <footer className="w-full bg-[#080b10] py-6 px-4 sm:px-6 mt-auto">
        <div className="max-w-[1720px] mx-auto flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-400">StockStuck Terminal</span>
            <span>•</span>
            <span>{t('footerTagline')}</span>
          </div>
          <div className="text-[11px] text-center">{t('dataDisclaimer')}</div>
          <div className="flex items-center gap-3 text-[11px]">
            <span
              className={syncStatus === 'synced' ? 'text-emerald-500/80' : syncStatus === 'error' ? 'text-amber-400/80' : 'text-slate-500'}
              title={t(syncStatus === 'synced' ? 'syncServer' : syncStatus === 'error' ? 'syncError' : 'syncLocal')}
            >
              ● {t(syncStatus === 'synced' ? 'syncServer' : syncStatus === 'error' ? 'syncError' : 'syncLocal')}
            </span>
            <span>© 2026 StockStuck</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
