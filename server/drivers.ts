import { getPair, loadHistory } from "./currency";
import type { GoldPrice } from "./gold";

const CACHE_MS = 15 * 60 * 1000;
const MIN_HISTORY = 60;

const assets = [
  { key: "gold", symbol: "GC=F", label: "Gold futures", currency: "USD", unit: "per troy ounce" },
  { key: "oil", symbol: "CL=F", label: "WTI crude futures", currency: "USD", unit: "per barrel" },
  { key: "dollarIndex", symbol: "DX-Y.NYB", label: "US Dollar Index", currency: "index", unit: "DXY points" },
] as const;

type Asset = (typeof assets)[number];
type DriverPrice = GoldPrice;
type YahooResponse = {
  chart?: {
    error?: { description?: string } | null;
    result?: Array<{
      timestamp?: number[];
      indicators?: { quote?: Array<{ close?: Array<number | null> }> };
    }> | null;
  };
};
type CachedAsset = { fetchedAt: number; prices: DriverPrice[] };
type FxObservation = { observedAt: Date; closeRate: number };
type DriverData = {
  key: Asset["key"];
  symbol: string;
  label: string;
  currency: string;
  unit: string;
  latest: number;
  asOf: string;
  change1dPct: number | null;
  change30dPct: number | null;
  laggedCorrelation: number | null;
  observations: number;
};
type DriverAnalysis = {
  pair: string;
  source: string;
  drivers: DriverData[];
};

const cache = new Map<string, CachedAsset>();

async function loadAsset(asset: Asset): Promise<DriverPrice[]> {
  const cached = cache.get(asset.key);
  if (cached && Date.now() - cached.fetchedAt < CACHE_MS) return cached.prices;

  const response = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(asset.symbol)}?range=2y&interval=1d`, {
    headers: { accept: "application/json", "user-agent": "RateAtlas/1.0" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`${asset.label} source unavailable (${response.status})`);
  const payload = await response.json() as YahooResponse;
  const chart = payload.chart?.result?.[0];
  if (!chart) throw new Error(payload.chart?.error?.description ?? `${asset.label} history is unavailable.`);
  const timestamps = chart.timestamp ?? [];
  const closes = chart.indicators?.quote?.[0]?.close ?? [];
  const prices = timestamps.map((timestamp, index) => ({
    date: new Date(timestamp * 1000).toISOString().slice(0, 10),
    close: Number(closes[index]),
  })).filter((point, index) =>
    Number.isFinite(point.close)
    && point.close > 0
    && (!index || point.date !== new Date(timestamps[index - 1] * 1000).toISOString().slice(0, 10)),
  ).sort((a, b) => a.date.localeCompare(b.date)).slice(-730);
  if (prices.length < MIN_HISTORY) throw new Error(`${asset.label} source returned too little history.`);

  cache.set(asset.key, { fetchedAt: Date.now(), prices });
  return prices;
}

function pearsonCorrelation(x: number[], y: number[]) {
  if (x.length < 2 || x.length !== y.length) return null;
  const meanX = x.reduce((sum, value) => sum + value, 0) / x.length;
  const meanY = y.reduce((sum, value) => sum + value, 0) / y.length;
  let covariance = 0;
  let varianceX = 0;
  let varianceY = 0;
  x.forEach((value, index) => {
    const dx = value - meanX;
    const dy = y[index] - meanY;
    covariance += dx * dy;
    varianceX += dx ** 2;
    varianceY += dy ** 2;
  });
  const scale = Math.sqrt(varianceX * varianceY);
  return scale ? covariance / scale : null;
}

function change(prices: DriverPrice[], days: number) {
  const latest = prices[prices.length - 1];
  const cutoff = new Date(`${latest.date}T00:00:00Z`).getTime() - days * 86_400_000;
  let previous: DriverPrice | undefined;
  for (const point of prices) {
    if (new Date(`${point.date}T00:00:00Z`).getTime() <= cutoff) previous = point;
    else break;
  }
  return previous ? (latest.close / previous.close - 1) * 100 : null;
}

export async function analyzeMarketDrivers(pairValue: string, fxHistory?: FxObservation[], assetHistory?: Partial<Record<Asset["key"], DriverPrice[]>>): Promise<DriverAnalysis> {
  const pair = getPair(pairValue);
  const fx = fxHistory ?? await loadHistory(pair.value, 730);
  const assetPrices = await Promise.all(assets.map(asset => assetHistory?.[asset.key] ? Promise.resolve(assetHistory[asset.key]!) : loadAsset(asset)));
  const fxByDate = new Map(fx.map(point => [point.observedAt.toISOString().slice(0, 10), point.closeRate]));

  const drivers = assets.map((asset, index) => {
    const prices = assetPrices[index];
    const assetByDate = new Map(prices.map(point => [point.date, point.close]));
    const dates = Array.from(assetByDate.keys()).filter(date => fxByDate.has(date)).sort();
    const returns: Array<{ driver: number; fx: number }> = [];
    for (let position = 1; position < dates.length; position += 1) {
      const previousDate = dates[position - 1];
      const currentDate = dates[position];
      const driverYesterday = assetByDate.get(previousDate)!;
      const driverToday = assetByDate.get(currentDate)!;
      const fxYesterday = fxByDate.get(previousDate)!;
      const fxToday = fxByDate.get(currentDate)!;
      const followingDate = dates[position + 1];
      const fxFollowing = followingDate ? fxByDate.get(followingDate)! : undefined;
      if (fxYesterday > 0 && driverYesterday > 0 && fxToday > 0 && driverToday > 0 && fxFollowing && fxToday > 0) {
        returns.push({ driver: driverToday / driverYesterday - 1, fx: fxFollowing / fxToday - 1 });
      }
    }

    const latest = prices[prices.length - 1];
    return {
      key: asset.key,
      symbol: asset.symbol,
      label: asset.label,
      currency: asset.currency,
      unit: asset.unit,
      latest: latest.close,
      asOf: latest.date,
      change1dPct: prices.length > 1 ? (latest.close / prices[prices.length - 2].close - 1) * 100 : null,
      change30dPct: change(prices, 30),
      laggedCorrelation: pearsonCorrelation(returns.map(point => point.driver), returns.map(point => point.fx)),
      observations: returns.length,
    };
  });

  return { pair: pair.value, source: "Yahoo Finance daily futures/index closes matched to Frankfurter/ECB reference-rate dates", drivers };
}
