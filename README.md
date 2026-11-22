# StockStuck

A market dashboard for Borsa Istanbul stocks, TEFAS funds, forex, commodities, crypto and global ETFs. It is built with React, TypeScript and Tailwind CSS on the front end and a small Express API on the back end.

## Features

- **Market overview:** a live ribbon with indices, currencies and commodities.
- **Asset pages:** price charts, key statistics, a technical-analysis gauge, related news, similar assets and an AI signal card for each symbol.
- **Heatmap:** a sector heatmap of the market.
- **Funds:** all TEFAS investment funds are searchable; a curated list is shown with live NAVs and official returns.
- **Screener and compare:** filter assets, and compare several of them side by side.
- **Macro view:** currencies, commodities, crypto, rates and a converter.
- **Portfolio:** track your own positions. Portfolio, trade history, watchlists and alerts are saved on the API server (`server/data/runtime/user-data.json`) and cached in the browser, so clearing the browser does not lose them.
- **AI Trading** (`/ai`): see below.
- **Search and notifications:** quick symbol search, price alerts, in-app notifications and optional browser push notifications.
- **Turkish and English:** the interface is available in both languages (it follows the browser language until you pick one). Pages are also available under Turkish paths (`/hisse/:symbol`, `/fonlar`, `/portfoy`, …).

## AI Trading

The AI Trading page (`/ai`) has four parts:

- **Live AI trader (demo money):** runs on the server and trades a **simulated** account with separate TRY and USD cash. By default it scores its watch list on 5-minute bars every minute. When an asset reaches a BUY signal on its latest completed bar, the market is open and the daily trend agrees, it opens a position right away. It then manages the position on its own: ATR stop-loss, break-even after +1R, a trailing stop, an optional take-profit and time stop, and an exit when the signal turns. A daily loss limit, a maximum number of positions and a re-entry cooldown cap the risk. You can close any position yourself, ask it to evaluate a symbol immediately, and watch everything update live. It never sends real orders and is not connected to any broker. Crypto trades around the clock, so the demo has activity even when stock markets are closed.
- **Signal scanner:** scores BIST, US, ETF or watchlist symbols with the same rule-based multi-factor model (trend, momentum and mean reversion, weighted by ADX trend strength) and lists the reasons behind each score.
- **Asset analysis:** the latest signal, an ATR-based risk plan and a two-year backtest of the same rules, compared with buy-and-hold.
- **Backtest:** tests the rules on 1 to 10 years of daily data. Signals are computed at the close and filled at the next open, with commission and slippage.

An optional **LLM analyst** (Claude) reviews the indicators, signal, backtest and headlines and returns a structured opinion. The trader can also ask it to confirm each new position and to review open positions periodically. To enable it, set an API key before starting the server:

```bash
ANTHROPIC_API_KEY=sk-ant-... npm run dev
```

Optional settings: `ANTHROPIC_MODEL` (default `claude-opus-5-5`) and `ANTHROPIC_EFFORT` (`low`, `medium` or `high`; default `medium`). Each analysis is a paid API call; analyses are cached for 15 minutes. Everything else works without a key.

**What to expect.** The defaults came from small comparisons: 12 assets over 5 years for daily signals, and 10 assets over one month of 5-minute bars for the live trader. No rule set beat buy-and-hold on strongly trending assets, and the intraday results were still slightly negative on average in that (falling) month even with the daily trend filter. Treat this as a research and learning tool.

## Getting started

Requirements: Node.js 20 or newer.

```bash
git clone https://github.com/Enesuygurs/stockstuck.git
cd stockstuck
npm install
npm run dev
```

`npm run dev` starts both parts together:

- the API server on `http://127.0.0.1:3001` (`server/server.js`);
- the Vite dev server on `http://localhost:5173`, which forwards `/api` to the API server.

You can also start them separately with `npm run dev:server` and `npm run dev:client`.

For production, run `npm run build` and then `npm start`. The API server then also serves the built app from `dist/`.

Server settings: `PORT` (default `3001`), `HOST` (default `127.0.0.1`) and `CORS_ORIGIN` (comma-separated origins that may call the API from another site; empty by default).

## Development

```bash
npm test             # unit tests (Vitest): indicators, strategy, backtest, trader, symbols, utils
npm run lint         # ESLint
npm run format       # Prettier (format:check to verify only)
npm run typecheck    # TypeScript
npm run check        # all of the above
```

GitHub Actions runs type checking, linting, the format check, the tests and the production build on every push to `main` and on pull requests (`.github/workflows/ci.yml`).

Interface text lives in `src/i18n/locales/`, one file per feature, each with Turkish and English entries. The compiler reports a missing English key. The client sends the interface language as `Accept-Language`, so API error messages (`server/lib/messages.js`) and data labels such as sectors, fund types and macro asset names (`server/data/translations.js`) come back in the same language; company and fund names are not translated.

## Project structure

```
server/
  server.js        app setup, security middleware, static hosting
  routes/          market and AI REST endpoints
  services/        Yahoo Finance, TEFAS, symbol classification, indicators, news
  ai/              signal model, backtester, live demo trader, LLM analyst
  data/            static symbol lists (names, sectors, approximate market caps)
  lib/             cache, HTTP and concurrency helpers
src/               React app (pages, components, context, services, utils, i18n)
public/            static assets and the service worker
```

## Data sources

Market data comes from public Yahoo Finance endpoints, and fund data from TEFAS. Neither is an official API for this use, so availability and accuracy are not guaranteed, and data may be delayed.

When a source does not return a value, the app shows "-" rather than an estimate. Market caps in the heatmap are approximate values from the local symbol list, not live figures.

## Disclaimer

This project is for personal and educational use. Nothing shown in the app, including the AI signals and the LLM analyst, is financial advice.
