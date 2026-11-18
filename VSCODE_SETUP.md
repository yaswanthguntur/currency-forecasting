# Rate Atlas — VS Code Setup

## Stack

This repository is a full-stack TypeScript application. The frontend uses React, Vite, Tailwind CSS, shadcn-style components, Recharts, and tRPC. The backend uses Express and tRPC. Drizzle ORM with MySQL/TiDB stores normalized exchange-rate observations and forecast runs. The market-data integration calls the public Frankfurter API, which is based on ECB reference rates.

## Requirements

Install Node.js 22 or newer. A MySQL-compatible database is optional: live rates, forecasts, and news sentiment work without it, while database access enables persistent observations and saved forecast runs. The local development command can be run with npm or pnpm.

## Install

```bash
pnpm install
cp env.template.txt .env
```

Edit `.env` with real private values. At minimum, configure `DATABASE_URL` for persistence and `JWT_SECRET` for sessions. Platform OAuth and built-in API variables should come from the managed project’s private environment configuration. Never commit `.env`.

## Optional database persistence

Create a MySQL-compatible database with table-creation privileges, set `DATABASE_URL`, and apply the existing Drizzle migration:

```bash
pnpm drizzle-kit migrate
```

Do not run destructive SQL against a database containing records. The application uses TLS for MySQL connections and falls back to live, non-persistent operation if database access or tables are unavailable.

## News sentiment

The dashboard fetches recent currency-related headlines from the public Google News RSS search feed and scores explicit currency-strength language with a transparent local rules-based analyzer. News requests are cached in memory for 15 minutes. This is an experimental signal, not a financial-domain language model; headline coverage and phrase interpretation can be incomplete. The numeric forecast remains the price-only baseline until a historical, time-ordered backtest shows that adding news improves it.

## Gold factor research

The dashboard also tracks the Yahoo Finance `GC=F` continuous COMEX gold-futures series in USD per troy ounce. It aligns up to two years of gold closes with exchange-rate observations, reports lagged return correlation, and compares the existing price-trend model with a gold-adjusted candidate in a rolling one-day walk-forward backtest. The gold candidate does not replace the main forecast; correlations are not causal evidence, and futures prices are a proxy rather than a gold spot quote.

## Additional market context

The dashboard offers a best-effort 15-minute Yahoo Finance FX chart, recent currency-related news tagged into macro topics, and lagged daily correlations for gold futures (`GC=F`), WTI crude futures (`CL=F`), and the US Dollar Index (`DX-Y.NYB`). Public endpoints may be delayed, rate-limited, or change without notice; they are suitable for a local prototype, not a licensed real-time trading feed. News headlines are reported events, not a scheduled release calendar. Cross-market relationships are descriptive. Gold's one-day walk-forward comparison is available separately; none of these additional indicators automatically changes the price-only forecast.

## Development

Start the complete frontend and backend with one command:

```bash
pnpm dev
```

Open the local URL printed by the server. The backend tRPC gateway is served below `/api/trpc`.

## Verification

Run the project checks before review or deployment:

```bash
pnpm check
pnpm test
pnpm build
```

The test suite covers authentication behavior, exchange-rate fallback, forecast mathematics, cache and persistence paths, router validation, and UTC-day freshness behavior.

## Production

Build and run the production bundle with:

```bash
pnpm build
NODE_ENV=production pnpm start
```

For the managed deployment, open the project management interface and use **Publish**. For an external Node host, configure Node 22, the required environment variables, a MySQL-compatible database, TLS, OAuth callback values, and the Drizzle migration before starting the production bundle.

## Data behavior

The backend retrieves a dynamic history window from Frankfurter/ECB reference rates, normalizes dates and numeric values, persists observations, and falls back to stored observations when the upstream request fails. The forecast uses a transparent 60-day ordinary-least-squares trend with a 95% residual band and projects business days. The result is informational only and is not financial advice.
