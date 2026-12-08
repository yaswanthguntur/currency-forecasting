export type DailyBar = {
  date: string;
  open: number | null;
  high: number;
  low: number;
  close: number;
  volume?: number | null;
};

type YahooResponse = {
  chart?: {
    error?: { description?: string } | null;
    result?: Array<{
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
          close?: Array<number | null>;
          volume?: Array<number | null>;
        }>;
      };
    }> | null;
  };
};

const CACHE_MS = 15 * 60 * 1000;
const cache = new Map<string, { fetchedAt: number; bars: DailyBar[] }>();

export async function loadYahooDaily(symbol: string, range: "1mo" | "2y" = "1mo"): Promise<DailyBar[]> {
  const cacheKey = `${symbol}:${range}`;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.fetchedAt < CACHE_MS) return cached.bars;

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=1d`;
  const response = await fetch(url, {
    headers: { accept: "application/json", "user-agent": "RateAtlas/1.0" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Yahoo Finance data unavailable for ${symbol} (${response.status}).`);

  const payload = await response.json() as YahooResponse;
  const chart = payload.chart?.result?.[0];
  if (!chart) throw new Error(payload.chart?.error?.description ?? `Yahoo Finance history is unavailable for ${symbol}.`);

  const timestamps = chart.timestamp ?? [];
  const quote = chart.indicators?.quote?.[0];
  const bars = timestamps.map((timestamp, index) => ({
    date: new Date(timestamp * 1000).toISOString().slice(0, 10),
    open: quote?.open?.[index] ?? null,
    high: Number(quote?.high?.[index]),
    low: Number(quote?.low?.[index]),
    close: Number(quote?.close?.[index]),
    volume: quote?.volume?.[index] ?? null,
  })).filter((bar, index) =>
    Number.isFinite(bar.high)
    && Number.isFinite(bar.low)
    && Number.isFinite(bar.close)
    && bar.high > 0
    && bar.low > 0
    && bar.close > 0
    && (!index || bar.date !== new Date(timestamps[index - 1] * 1000).toISOString().slice(0, 10)),
  ).sort((a, b) => a.date.localeCompare(b.date));

  if (!bars.length) throw new Error(`Yahoo Finance returned no usable daily prices for ${symbol}.`);
  cache.set(cacheKey, { fetchedAt: Date.now(), bars });
  return bars;
}
