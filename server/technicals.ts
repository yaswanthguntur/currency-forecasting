import { getPair } from "./currency";
import { loadYahooDaily, type DailyBar } from "./marketData";

const PERIOD = 14;
const EMA_SHORT = 20;
const EMA_LONG = 50;
const BOLLINGER_PERIOD = 20;
const SOURCE = "Yahoo Finance daily FX OHLC";

export type TechnicalIndicators = {
  pair: string;
  source: string;
  asOf: string;
  close: number;
  ema20: number;
  ema50: number;
  rsi14: number;
  stochasticK: number;
  stochasticD: number;
  adx14: number;
  atr14: number;
  bollinger: { middle: number; upper: number; lower: number };
  pivot: { pivot: number; support1: number; support2: number; resistance1: number; resistance2: number };
};

function ema(values: number[], period: number) {
  if (values.length < period) throw new Error(`At least ${period} daily closes are required to calculate EMA(${period}).`);
  const initial = values.slice(0, period).reduce((sum, value) => sum + value, 0) / period;
  const multiplier = 2 / (period + 1);
  return values.slice(period).reduce((previous, value) => value * multiplier + previous * (1 - multiplier), initial);
}

function rsi(values: number[], period: number) {
  if (values.length <= period) throw new Error(`At least ${period + 1} daily closes are required to calculate RSI(${period}).`);
  let averageGain = 0;
  let averageLoss = 0;
  for (let index = 1; index <= period; index += 1) {
    const change = values[index] - values[index - 1];
    averageGain += Math.max(change, 0);
    averageLoss += Math.max(-change, 0);
  }
  averageGain /= period;
  averageLoss /= period;
  for (let index = period + 1; index < values.length; index += 1) {
    const change = values[index] - values[index - 1];
    averageGain = (averageGain * (period - 1) + Math.max(change, 0)) / period;
    averageLoss = (averageLoss * (period - 1) + Math.max(-change, 0)) / period;
  }
  if (averageLoss === 0) return averageGain === 0 ? 50 : 100;
  return 100 - 100 / (1 + averageGain / averageLoss);
}

function stochastic(bars: DailyBar[], period: number) {
  const values: number[] = [];
  for (let index = period - 1; index < bars.length; index += 1) {
    const window = bars.slice(index - period + 1, index + 1);
    const highest = Math.max(...window.map(bar => bar.high));
    const lowest = Math.min(...window.map(bar => bar.low));
    values.push(highest === lowest ? 50 : ((bars[index].close - lowest) / (highest - lowest)) * 100);
  }
  if (values.length < 3) throw new Error("Not enough daily OHLC history to calculate the stochastic oscillator.");
  return {
    k: values[values.length - 1],
    d: values.slice(-3).reduce((sum, value) => sum + value, 0) / 3,
  };
}

function trueRanges(bars: DailyBar[]) {
  return bars.slice(1).map((bar, index) => {
    const previousClose = bars[index].close;
    return Math.max(bar.high - bar.low, Math.abs(bar.high - previousClose), Math.abs(bar.low - previousClose));
  });
}

function averageTrueRange(bars: DailyBar[], period: number) {
  const ranges = trueRanges(bars);
  let average = ranges.slice(0, period).reduce((sum, value) => sum + value, 0) / period;
  for (let index = period; index < ranges.length; index += 1) {
    average = (average * (period - 1) + ranges[index]) / period;
  }
  return average;
}

function adx(bars: DailyBar[], period: number) {
  const trueRange = trueRanges(bars);
  const positiveMovement: number[] = [];
  const negativeMovement: number[] = [];
  for (let index = 1; index < bars.length; index += 1) {
    const up = bars[index].high - bars[index - 1].high;
    const down = bars[index - 1].low - bars[index].low;
    positiveMovement.push(up > down && up > 0 ? up : 0);
    negativeMovement.push(down > up && down > 0 ? down : 0);
  }

  if (trueRange.length < period * 2) throw new Error(`At least ${period * 2 + 1} daily bars are required to calculate ADX(${period}).`);
  let smoothedRange = trueRange.slice(0, period).reduce((sum, value) => sum + value, 0);
  let smoothedPositive = positiveMovement.slice(0, period).reduce((sum, value) => sum + value, 0);
  let smoothedNegative = negativeMovement.slice(0, period).reduce((sum, value) => sum + value, 0);
  const directionalIndexes: number[] = [];

  for (let index = period - 1; index < trueRange.length; index += 1) {
    if (index >= period) {
      smoothedRange = smoothedRange - smoothedRange / period + trueRange[index];
      smoothedPositive = smoothedPositive - smoothedPositive / period + positiveMovement[index];
      smoothedNegative = smoothedNegative - smoothedNegative / period + negativeMovement[index];
    }
    const plus = smoothedRange ? 100 * smoothedPositive / smoothedRange : 0;
    const minus = smoothedRange ? 100 * smoothedNegative / smoothedRange : 0;
    directionalIndexes.push(plus + minus ? 100 * Math.abs(plus - minus) / (plus + minus) : 0);
  }

  if (directionalIndexes.length < period) throw new Error(`At least ${period * 2 + 1} daily bars are required to calculate ADX(${period}).`);
  let result = directionalIndexes.slice(0, period).reduce((sum, value) => sum + value, 0) / period;
  for (let index = period; index < directionalIndexes.length; index += 1) {
    result = (result * (period - 1) + directionalIndexes[index]) / period;
  }
  return result;
}

function bollinger(values: number[], period: number) {
  if (values.length < period) throw new Error(`At least ${period} daily closes are required to calculate Bollinger Bands(${period}).`);
  const window = values.slice(-period);
  const middle = window.reduce((sum, value) => sum + value, 0) / period;
  const standardDeviation = Math.sqrt(window.reduce((sum, value) => sum + (value - middle) ** 2, 0) / period);
  return { middle, upper: middle + standardDeviation * 2, lower: middle - standardDeviation * 2 };
}

function pivot(bars: DailyBar[]) {
  if (bars.length < 2) throw new Error("At least two daily OHLC bars are required to calculate pivot points.");
  const previous = bars[bars.length - 2];
  const point = (previous.high + previous.low + previous.close) / 3;
  return {
    pivot: point,
    support1: point * 2 - previous.high,
    support2: point - (previous.high - previous.low),
    resistance1: point * 2 - previous.low,
    resistance2: point + (previous.high - previous.low),
  };
}

export function calculateTechnicalIndicators(pair: string, bars: DailyBar[]): TechnicalIndicators {
  const ordered = bars.filter(bar =>
    Number.isFinite(bar.high)
    && Number.isFinite(bar.low)
    && Number.isFinite(bar.close)
    && bar.high >= bar.low
    && bar.close > 0,
  ).sort((a, b) => a.date.localeCompare(b.date));
  const closes = ordered.map(bar => bar.close);
  if (ordered.length < 2 * PERIOD + 1) {
    throw new Error(`At least ${2 * PERIOD + 1} valid daily OHLC bars are required to calculate all indicators.`);
  }
  return {
    pair: getPair(pair).value,
    source: SOURCE,
    asOf: ordered[ordered.length - 1].date,
    close: closes[closes.length - 1],
    ema20: ema(closes, EMA_SHORT),
    ema50: ema(closes, EMA_LONG),
    rsi14: rsi(closes, PERIOD),
    stochasticK: stochastic(ordered, PERIOD).k,
    stochasticD: stochastic(ordered, PERIOD).d,
    adx14: adx(ordered, PERIOD),
    atr14: averageTrueRange(ordered, PERIOD),
    bollinger: bollinger(closes, BOLLINGER_PERIOD),
    pivot: pivot(ordered),
  };
}

export async function loadTechnicalIndicators(pairValue: string): Promise<TechnicalIndicators> {
  const pair = getPair(pairValue);
  const bars = await loadYahooDaily(`${pair.base}${pair.quote}=X`, "2y");
  return calculateTechnicalIndicators(pair.value, bars);
}
