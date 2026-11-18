import { getPair } from "./currency";

const CACHE_MS = 60 * 1000;

export type IntradayCandle = { timestamp: string; close: number };
export type IntradayResult = {
  pair: string;
  interval: string;
  source: string;
  fetchedAt: string;
  latestTimestamp: string;
  latestRate: number;
  candles: IntradayCandle[];
};

type YahooChartResponse = {
  chart?: {
    error?: { description?: string } | null;
    result?: Array<{
      timestamp?: number[];
      indicators?: { quote?: Array<{ close?: Array<number | null> }> };
    }> | null;
  };
};

const cache = new Map<string, { fetchedAt: number; result: IntradayResult }>();

export async function loadIntraday(pairValue: string): Promise<IntradayResult> {
  const pair = getPair(pairValue);
  const cached = cache.get(pair.value);
  if (cached && Date.now() - cached.fetchedAt < CACHE_MS) return cached.result;

  const symbol = `${pair.base}${pair.quote}=X`;
  const response = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5d&interval=15m`, {
    headers: { accept: "application/json", "user-agent": "RateAtlas/1.0" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Intraday FX source unavailable (${response.status})`);
  const payload = await response.json() as YahooChartResponse;
  const chart = payload.chart?.result?.[0];
  if (!chart) throw new Error(payload.chart?.error?.description ?? `Intraday FX history is unavailable for ${pair.label}.`);

  const timestamps = chart.timestamp ?? [];
  const closes = chart.indicators?.quote?.[0]?.close ?? [];
  const candles = timestamps.map((timestamp, index) => ({
    timestamp: new Date(timestamp * 1000).toISOString(),
    close: Number(closes[index]),
  })).filter(candle => Number.isFinite(candle.close) && candle.close > 0);
  if (!candles.length) throw new Error(`Intraday FX source returned no usable prices for ${pair.label}.`);

  const fetchedAt = Date.now();
  const result: IntradayResult = {
    pair: pair.value,
    interval: "15-minute",
    source: `Yahoo Finance · ${symbol}`,
    fetchedAt: new Date(fetchedAt).toISOString(),
    latestTimestamp: candles[candles.length - 1].timestamp,
    latestRate: candles[candles.length - 1].close,
    candles,
  };
  cache.set(pair.value, { fetchedAt, result });
  return result;
}
