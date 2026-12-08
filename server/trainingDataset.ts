import { getPair } from "./currency";
import type { DailyBar } from "./marketData";
import { calculateTechnicalIndicators } from "./technicals";

export const TRAINING_DATASET_COLUMNS = [
  "pair", "baseCurrency", "quoteCurrency", "observationDate",
  "referenceCloseRate", "ohlcOpen", "ohlcHigh", "ohlcLow", "ohlcClose", "ohlcVolume",
  "referenceLag1", "referenceLag2", "referenceLag3", "referenceLag5", "referenceLag10", "referenceLag20",
  "referenceReturn1dPct", "referenceReturn3dPct", "referenceReturn5dPct", "referenceReturn10dPct", "referenceReturn20dPct",
  "referenceVolatility5dPct", "referenceVolatility10dPct", "referenceVolatility20dPct",
  "sma5", "sma10", "sma20", "sma50",
  "ema12", "ema20", "ema26", "ema50",
  "rsi14", "stochasticK14", "stochasticD3", "adx14", "atr14",
  "bollingerLower20", "bollingerMiddle20", "bollingerUpper20", "bollingerWidthPct", "bollingerPercentB",
  "macd12_26", "macdSignal9", "macdHistogram",
  "pivotPoint", "support1", "support2", "resistance1", "resistance2",
  "dayOfWeek", "month",
  "targetNextObservedCloseRate", "targetNextReturnPct",
  "target5thObservedCloseRate", "target5ObservationReturnPct",
  "target10thObservedCloseRate", "target10ObservationReturnPct",
  "featureWindowReady", "targetNextAvailable", "referenceSource", "ohlcSource",
] as const;

export type TrainingDatasetRow = Record<(typeof TRAINING_DATASET_COLUMNS)[number], string | number | boolean | null>;
export type ReferencePoint = { observedAt: Date; closeRate: number; source: string };

function average(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function sma(values: number[], period: number) {
  return values.length >= period ? average(values.slice(-period)) : null;
}

function emaSeries(values: number[], period: number): Array<number | null> {
  const result: Array<number | null> = Array.from({ length: values.length }, () => null);
  if (values.length < period) return result;
  let current = average(values.slice(0, period))!;
  result[period - 1] = current;
  const multiplier = 2 / (period + 1);
  for (let index = period; index < values.length; index += 1) {
    current += multiplier * (values[index] - current);
    result[index] = current;
  }
  return result;
}

function percentChange(current: number, previous: number | undefined) {
  return previous !== undefined && previous > 0 ? (current / previous - 1) * 100 : null;
}

function volatility(values: number[], period: number) {
  if (values.length <= period) return null;
  const changes = values.slice(-period - 1).slice(1).map((value, index) => Math.log(value / values[values.length - period - 1 + index]));
  const mean = average(changes);
  if (mean === null) return null;
  return Math.sqrt(changes.reduce((sum, value) => sum + (value - mean) ** 2, 0) / changes.length) * 100;
}

function targetAt(history: ReferencePoint[], index: number, offset: number) {
  const target = history[index + offset];
  if (!target) return { close: null, change: null };
  return {
    close: target.closeRate,
    change: percentChange(target.closeRate, history[index].closeRate),
  };
}

export function buildTrainingDatasetRows(
  pairValue: string,
  referenceHistory: ReferencePoint[],
  bars: DailyBar[],
): TrainingDatasetRow[] {
  const pair = getPair(pairValue);
  const references = [...referenceHistory]
    .filter(point => Number.isFinite(point.closeRate) && point.closeRate > 0)
    .sort((a, b) => a.observedAt.getTime() - b.observedAt.getTime());
  const orderedBars = [...bars]
    .filter(bar => Number.isFinite(bar.high) && Number.isFinite(bar.low) && Number.isFinite(bar.close) && bar.close > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  const barIndexes = new Map(orderedBars.map((bar, index) => [bar.date, index]));
  const barByDate = new Map(orderedBars.map(bar => [bar.date, bar]));
  const referenceCloses = references.map(point => point.closeRate);

  return references.map((reference, referenceIndex) => {
    const date = reference.observedAt.toISOString().slice(0, 10);
    const barIndex = barIndexes.get(date);
    const bar = barByDate.get(date);
    const featureReady = barIndex !== undefined && barIndex >= 49 && referenceIndex >= 20;
    const prefix = barIndex === undefined ? [] : orderedBars.slice(0, barIndex + 1);
    const closes = prefix.map(item => item.close);
    const technicals = featureReady ? calculateTechnicalIndicators(pair.value, prefix) : null;
    const ema12 = emaSeries(closes, 12);
    const ema20 = emaSeries(closes, 20);
    const ema26 = emaSeries(closes, 26);
    const ema50 = emaSeries(closes, 50);
    const macdValues = ema12.map((value, index) =>
      value !== null && ema26[index] !== null ? value - ema26[index]! : null,
    );
    const validMacd = macdValues.filter((value): value is number => value !== null);
    const macdSignal = emaSeries(validMacd, 9);
    const macd = macdValues[macdValues.length - 1] ?? null;
    const signal = macdSignal[macdSignal.length - 1] ?? null;
    const currentReference = reference.closeRate;
    const nextTarget = targetAt(references, referenceIndex, 1);
    const target5 = targetAt(references, referenceIndex, 5);
    const target10 = targetAt(references, referenceIndex, 10);
    const bollinger = technicals?.bollinger;
    const bollingerWidthPct = bollinger?.middle ? (bollinger.upper - bollinger.lower) / bollinger.middle * 100 : null;
    const bollingerPercentB = bollinger && bollinger.upper !== bollinger.lower
      ? (closes[closes.length - 1] - bollinger.lower) / (bollinger.upper - bollinger.lower)
      : null;
    const calendarDate = new Date(`${date}T00:00:00.000Z`);

    return {
      pair: pair.value,
      baseCurrency: pair.base,
      quoteCurrency: pair.quote,
      observationDate: date,
      referenceCloseRate: currentReference,
      ohlcOpen: bar?.open ?? null,
      ohlcHigh: bar?.high ?? null,
      ohlcLow: bar?.low ?? null,
      ohlcClose: bar?.close ?? null,
      ohlcVolume: bar?.volume ?? null,
      referenceLag1: referenceCloses[referenceIndex - 1] ?? null,
      referenceLag2: referenceCloses[referenceIndex - 2] ?? null,
      referenceLag3: referenceCloses[referenceIndex - 3] ?? null,
      referenceLag5: referenceCloses[referenceIndex - 5] ?? null,
      referenceLag10: referenceCloses[referenceIndex - 10] ?? null,
      referenceLag20: referenceCloses[referenceIndex - 20] ?? null,
      referenceReturn1dPct: percentChange(currentReference, referenceCloses[referenceIndex - 1]),
      referenceReturn3dPct: percentChange(currentReference, referenceCloses[referenceIndex - 3]),
      referenceReturn5dPct: percentChange(currentReference, referenceCloses[referenceIndex - 5]),
      referenceReturn10dPct: percentChange(currentReference, referenceCloses[referenceIndex - 10]),
      referenceReturn20dPct: percentChange(currentReference, referenceCloses[referenceIndex - 20]),
      referenceVolatility5dPct: volatility(referenceCloses.slice(0, referenceIndex + 1), 5),
      referenceVolatility10dPct: volatility(referenceCloses.slice(0, referenceIndex + 1), 10),
      referenceVolatility20dPct: volatility(referenceCloses.slice(0, referenceIndex + 1), 20),
      sma5: sma(closes, 5),
      sma10: sma(closes, 10),
      sma20: sma(closes, 20),
      sma50: sma(closes, 50),
      ema12: ema12[ema12.length - 1] ?? null,
      ema20: ema20[ema20.length - 1] ?? null,
      ema26: ema26[ema26.length - 1] ?? null,
      ema50: ema50[ema50.length - 1] ?? null,
      rsi14: technicals?.rsi14 ?? null,
      stochasticK14: technicals?.stochasticK ?? null,
      stochasticD3: technicals?.stochasticD ?? null,
      adx14: technicals?.adx14 ?? null,
      atr14: technicals?.atr14 ?? null,
      bollingerLower20: bollinger?.lower ?? null,
      bollingerMiddle20: bollinger?.middle ?? null,
      bollingerUpper20: bollinger?.upper ?? null,
      bollingerWidthPct,
      bollingerPercentB,
      macd12_26: macd,
      macdSignal9: signal,
      macdHistogram: macd !== null && signal !== null ? macd - signal : null,
      pivotPoint: technicals?.pivot.pivot ?? null,
      support1: technicals?.pivot.support1 ?? null,
      support2: technicals?.pivot.support2 ?? null,
      resistance1: technicals?.pivot.resistance1 ?? null,
      resistance2: technicals?.pivot.resistance2 ?? null,
      dayOfWeek: calendarDate.getUTCDay(),
      month: calendarDate.getUTCMonth() + 1,
      targetNextObservedCloseRate: nextTarget.close,
      targetNextReturnPct: nextTarget.change,
      target5thObservedCloseRate: target5.close,
      target5ObservationReturnPct: target5.change,
      target10thObservedCloseRate: target10.close,
      target10ObservationReturnPct: target10.change,
      featureWindowReady: featureReady,
      targetNextAvailable: nextTarget.close !== null,
      referenceSource: reference.source,
      ohlcSource: bar ? "Yahoo Finance daily FX OHLC" : null,
    };
  });
}
