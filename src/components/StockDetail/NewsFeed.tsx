import React, { useState, useEffect } from 'react';
import { api, isAbortError } from '../../services/api';
import { AssetType, NewsItem } from '../../types/stock';
import { useApp } from '../../context/AppContext';
import { useT } from '../../i18n';
import messages from '../../i18n/locales/stock';
import { Newspaper } from 'lucide-react';
import { displaySymbol, getAssetType } from '../../utils/assetUrl';
import { formatDate } from '../../utils/format';

interface NewsFeedProps {
  /** API symbol (e.g. THYAO.IS, AAPL) */
  symbol: string;
  type?: AssetType;
}

export const NewsFeed: React.FC<NewsFeedProps> = ({ symbol, type }) => {
  const { language } = useApp();
  const t = useT(messages);
  const [news, setNews] = useState<NewsItem[]>([]);
  const [loading, setLoading] = useState(true);

  // TEFAS funds (3-letter code + .IS) have no news feed.
  const isTefasFund = /^[A-Z0-9]{3}\.IS$/i.test(symbol) && getAssetType(symbol, type) === 'fund';

  useEffect(() => {
    setNews([]);
    if (isTefasFund) {
      setLoading(false);
      return;
    }

    const ctrl = new AbortController();
    setLoading(true);
    api
      .getNews(symbol, { type, signal: ctrl.signal })
      .then((res) => {
        if (!ctrl.signal.aborted) setNews(res || []);
      })
      .catch((err) => {
        if (!isAbortError(err)) console.warn('News error:', err);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });

    return () => ctrl.abort();
  }, [symbol, type, isTefasFund]);

  // No card for funds, while loading, or when there is no news
  if (isTefasFund || loading || news.length === 0) {
    return null;
  }

  const sentimentHint = t('sentimentHint');

  return (
    <div className="bg-[#101520] rounded-2xl p-5 flex flex-col gap-4 shadow-lg">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
        <div className="flex items-center gap-2.5">
          <Newspaper className="w-5 h-5 text-sky-400 shrink-0" />
          <h3 className="font-bold text-sm sm:text-base text-white">{t('newsTitle')}</h3>
        </div>
        <span className="text-xs text-slate-400 font-mono font-bold">{displaySymbol(symbol)}</span>
      </div>

      {/* List with generous spacing */}
      <div className="flex flex-col gap-3.5">
        {news.slice(0, 5).map((item) => {
          const isBullish = item.sentiment === 'BULLISH';
          const isBearish = item.sentiment === 'BEARISH';
          const sentimentLabel = isBullish ? t('signalPositive') : isBearish ? t('signalNegative') : t('signalNeutral');
          return (
            <a
              key={item.id}
              href={item.link && item.link !== '#' ? item.link : `https://finance.yahoo.com/quote/${symbol}`}
              target="_blank"
              rel="noreferrer"
              className="p-4 bg-[#131a26] hover:bg-[#172030] rounded-xl flex items-start justify-between gap-4 transition text-left group shadow-sm"
            >
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <span className="font-semibold text-emerald-400">{item.publisher}</span>
                  {item.publishedAt && (
                    <>
                      <span>•</span>
                      <span>{formatDate(item.publishedAt, language, true)}</span>
                    </>
                  )}
                </div>
                <h4 className="text-sm font-semibold text-slate-200 group-hover:text-white transition leading-snug">{item.title}</h4>
              </div>

              <div className="flex flex-col items-end gap-0.5 shrink-0 pt-0.5" title={sentimentHint}>
                <span
                  className={`text-[11px] px-2.5 py-1 rounded-lg font-mono font-bold ${
                    isBullish
                      ? 'text-emerald-400 bg-emerald-500/15'
                      : isBearish
                        ? 'text-rose-400 bg-rose-500/15'
                        : 'text-slate-300 bg-[#1a2333]'
                  }`}
                >
                  {sentimentLabel}
                </span>
                <span className="text-[9px] text-slate-500 font-sans">{t('sentimentKeyword')}</span>
              </div>
            </a>
          );
        })}
      </div>
    </div>
  );
};
