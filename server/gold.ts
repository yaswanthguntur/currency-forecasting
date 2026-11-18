import { getPair, loadHistory } from "./currency";

const GOLD_SYMBOL = "GC=F";
const GOLD_SOURCE = "Yahoo Finance · COMEX gold futures (GC=F)";
const GOLD_CACHE_MS = 15 * 60 * 1000;
const LOOKBACK = 60;
let cachedGold: { fetchedAt: number; prices: GoldPrice[] } | undefined;

export type GoldPrice = { date: string; close: number };
type FxObservation = { observedAt: Date; closeRate: number };

type YahooResponse = {
  chart?: {
    error?: { description?: string } | null;
    result?: Array<{
      timestamp?: number[];
      indicators?: { quote?: Array<{ close?: Array<number | null> }> };
    }> | null;
  };
};

function isoDate(timestamp: number) {
  return new Date(timestamp * 1000).toISOString().slice(0, 10);
}

export async function loadGoldPrices(): Promise<GoldPrice[]> {
  if (cachedGold && Date.now() - cachedGold.fetchedAt < GOLD_CACHE_MS) return cachedGold.prices;

  const response = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/GC%3DF?range=2y&interval=1d`, {
    headers: { accept: "application/json", "user-agent": "RateAtlas/1.0" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Gold price source unavailable (${response.status})`);
  const payload = await response.json() as YahooResponse;
  const chart = payload.chart?.result?.[0];
  if (!chart) throw new Error(payload.chart?.error?.description ?? "Gold price history is unavailable.");

  const timestamps = chart.timestamp ?? [];
  const closes = chart.indicators?.quote?.[0]?.close ?? [];
  const prices = timestamps
    .map((timestamp, index) => ({ date: isoDate(timestamp), close: Number(closes[index]) }))
    .filter((point, index) => Number.isFinite(point.close) && point.close > 0 && (!index || point.date !== isoDate(timestamps[index - 1])))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-730);
  if (prices.length < LOOKBACK + 2) throw new Error("Gold price source returned too little history for comparison.");

  cachedGold = { fetchedAt: Date.now(), prices };
  return prices;
}

function predictTrend(values: number[]) {
  const count = values.length;
  const meanX = (count - 1) / 2;
  const meanY = values.reduce((sum, value) => sum + value, 0) / count;
  let numerator = 0;
  let denominator = 0;
  values.forEach((value, index) => {
    numerator += (index - meanX) * (value - meanY);
    denominator += (index - meanX) ** 2;
  });
  const slope = denominator ? numerator / denominator : 0;
  const intercept = meanY - slope * meanX;
  return intercept + slope * count;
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

function backtest(aligned: Array<{ date: string; rate: number; gold: number }>) {
  if (aligned.length < 182) return null;
  const testStart = Math.max(LOOKBACK + LOOKBACK + 1, aligned.length - 120);
  const baselineErrors: number[] = [];
  const goldErrors: number[] = [];
  let baselineDirectionHits = 0;
  let goldDirectionHits = 0;
  let testCount = 0;
  let latestSensitivity = 0;

  for (let target = testStart; target < aligned.length; target += 1) {
    const trainingStart = Math.max(LOOKBACK + 1, target - 120);
    let covariance = 0;
    let goldVariance = 0;
    for (let index = trainingStart; index < target; index += 1) {
      const historicalGoldReturn = aligned[index - 1].gold / aligned[index - 2].gold - 1;
      const historicalRateReturn = aligned[index].rate / aligned[index - 1].rate - 1;
      const historicalBaseline = predictTrend(aligned.slice(index - LOOKBACK, index).map(point => point.rate));
      const baselineReturn = historicalBaseline / aligned[index - 1].rate - 1;
      const baselineResidual = historicalRateReturn - baselineReturn;
      covariance += historicalGoldReturn * baselineResidual;
      goldVariance += historicalGoldReturn ** 2;
    }

    const sensitivity = covariance / (goldVariance + 0.001);
    const points = aligned.slice(target - LOOKBACK, target);
    const baselinePrediction = predictTrend(points.map(point => point.rate));
    const goldReturn = aligned[target - 1].gold / aligned[target - 2].gold - 1;
    const lastRate = aligned[target - 1].rate;
    const goldPrediction = Math.max(0.0001, baselinePrediction + sensitivity * goldReturn * lastRate);
    const actual = aligned[target].rate;
    const baselineReturn = baselinePrediction / lastRate - 1;
    const goldAdjustedReturn = goldPrediction / lastRate - 1;
    const actualReturn = actual / lastRate - 1;
    const baselineError = (baselineReturn - actualReturn) * 10_000;
    const goldError = (goldAdjustedReturn - actualReturn) * 10_000;

    baselineErrors.push(baselineError);
    goldErrors.push(goldError);
    if (Math.sign(baselineReturn) === Math.sign(actualReturn)) baselineDirectionHits += 1;
    if (Math.sign(goldAdjustedReturn) === Math.sign(actualReturn)) goldDirectionHits += 1;
    testCount += 1;
    latestSensitivity = sensitivity;
  }

  const rmse = (errors: number[]) => Math.sqrt(errors.reduce((sum, error) => sum + error ** 2, 0) / errors.length);
  const mae = (errors: number[]) => errors.reduce((sum, error) => sum + Math.abs(error), 0) / errors.length;
  const baselineRmse = rmse(baselineErrors);
  const goldRmse = rmse(goldErrors);
  return {
    sampleDays: testCount,
    startDate: aligned[testStart].date,
    endDate: aligned[aligned.length - 1].date,
    baseline: {
      rmseBps: baselineRmse,
      maeBps: mae(baselineErrors),
      directionAccuracyPct: baselineDirectionHits / testCount * 100,
    },
    withGold: {
      rmseBps: goldRmse,
      maeBps: mae(goldErrors),
      directionAccuracyPct: goldDirectionHits / testCount * 100,
    },
    rmseImprovementPct: baselineRmse ? (baselineRmse - goldRmse) / baselineRmse * 100 : 0,
    latestGoldSensitivity: latestSensitivity,
  };
}

function changeSince(prices: GoldPrice[], days: number) {
  const latest = prices[prices.length - 1];
  const cutoff = new Date(`${latest.date}T00:00:00.000Z`).getTime() - days * 86_400_000;
  let previous: GoldPrice | undefined;
  for (const point of prices) {
    if (new Date(`${point.date}T00:00:00.000Z`).getTime() <= cutoff) previous = point;
    else break;
  }
  return previous ? (latest.close / previous.close - 1) * 100 : null;
}

export async function analyzeGoldImpact(pairValue: string, fxHistory?: FxObservation[], goldHistory?: GoldPrice[]) {
  const pair = getPair(pairValue);
  const [fx, gold] = await Promise.all([
    fxHistory ? Promise.resolve(fxHistory) : loadHistory(pair.value, 730),
    goldHistory ? Promise.resolve(goldHistory) : loadGoldPrices(),
  ]);
  const goldByDate = new Map(gold.map(point => [point.date, point.close]));
  const aligned = fx
    .map(point => {
      const date = point.observedAt.toISOString().slice(0, 10);
      return { date, rate: point.closeRate, gold: goldByDate.get(date) };
    })
    .filter((point): point is { date: string; rate: number; gold: number } =>
      Number.isFinite(point.rate) && point.rate > 0 && point.gold !== undefined,
    )
    .sort((a, b) => a.date.localeCompare(b.date));
  const laggedGoldReturns: number[] = [];
  const nextFxReturns: number[] = [];
  for (let index = 2; index < aligned.length; index += 1) {
    laggedGoldReturns.push(aligned[index - 1].gold / aligned[index - 2].gold - 1);
    nextFxReturns.push(aligned[index].rate / aligned[index - 1].rate - 1);
  }

  const latestGold = gold[gold.length - 1];
  return {
    pair: pair.value,
    goldSymbol: GOLD_SYMBOL,
    source: GOLD_SOURCE,
    goldPriceUsdPerOunce: latestGold.close,
    goldAsOf: latestGold.date,
    change1dPct: gold.length > 1 ? (latestGold.close / gold[gold.length - 2].close - 1) * 100 : null,
    change30dPct: changeSince(gold, 30),
    laggedCorrelation: pearsonCorrelation(laggedGoldReturns, nextFxReturns),
    correlationDays: laggedGoldReturns.length,
    alignedDays: aligned.length,
    backtest: backtest(aligned),
    history: gold.slice(-90),
  };
}
