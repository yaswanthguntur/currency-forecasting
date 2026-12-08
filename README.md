# Currency Forecasting Dashboard

A full-stack TypeScript application for exploring currency trends, forecasts, and related financial data.

## Research dashboard

Open `/research` or choose **Technical & macro lab** from the forecast overview to select a supported currency pair and an exact weekday in the next 30-weekday forecast window. Exchange-specific holidays are not excluded. The dashboard displays EMA (20/50), RSI (14), Stochastic (14, 3), ADX (14), ATR (14), Bollinger Bands (20, 2σ), and classic pivot points from Yahoo Finance daily FX OHLC data. It also shows Nifty 50, India's interbank rate and annual CPI inflation, the S&P 500, the effective US federal funds rate and CPI inflation, COMEX gold, India's foreign-exchange reserves excluding gold, and India's 10-year government bond yield from Yahoo Finance and FRED/OECD.

Each reading is shown with its source and latest observation date. Some macro series are monthly or annual rather than live; FRED distributes series from OECD, the World Bank, IMF, Federal Reserve, and U.S. BLS. The trend baseline does not use technical or macro readings. Missing source data is shown as unavailable rather than replaced with a synthetic value.

## Forecast models

On the forecast overview, select the 60-day trend baseline, an LSTM, a GRU, or the hybrid trend + LSTM + GRU ensemble. Recurrent models train on up to 730 days of aligned ECB reference rates and Yahoo Finance daily FX bars. Each 20-observation input sequence includes lagged returns, realized volatility, moving-average distances, RSI, stochastic, ADX, ATR, Bollinger, MACD, and pivot features. The chronological 80/20 split keeps the most recent target sequences out of training; its errors inform the displayed metrics and confidence band. The hybrid weights its three forecasts by their holdout errors. The chart interpolates between the current rate and the model's horizon endpoint; it is not a sequence of independently predicted daily rates. Model results are experimental and informational, not financial advice.

## Project dataset

Open `/dataset` or choose **Project dataset** in the forecast overview to download a 60+ column, Excel-compatible training CSV. It includes reference rates, aligned Yahoo Finance OHLC, lagged rates and returns, realized volatility, SMA/EMA, RSI, stochastic, ADX, ATR, Bollinger Bands, MACD, classic pivots, calendar values, and separate one-, five-, and ten-observation forward targets. Features use only data on or before their row date; future target columns are labels, not inputs. Filter `featureWindowReady` and `targetNextAvailable` for one-step training, and use chronological train/test splits. When the database is empty, the export retrieves up to 730 days per supported pair from Frankfurter/ECB. Historical macro series are not forward-filled into FX rows because their publication/revision timing is not available for a leakage-safe join.

## Development

```bash
pnpm install
pnpm run dev
```

In VS Code, open **Run and Debug** and select **Run Currency Forecasting Dashboard** to start the development server and open the app in Chrome.

## Quality checks

```bash
pnpm run check
pnpm test
pnpm run build
```
