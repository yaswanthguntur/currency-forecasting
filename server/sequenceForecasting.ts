import * as tf from "@tensorflow/tfjs";
import type { DailyBar } from "./marketData";
import type { ForecastModel } from "./forecasting";
import { calculateForecast, type ForecastPoint, type ForecastResult } from "./forecasting";
import { buildTrainingDatasetRows, type ReferencePoint, type TrainingDatasetRow } from "./trainingDataset";

const SEQUENCE_LENGTH = 20;
const TRAINING_EPOCHS = 12;
const MIN_TRAINING_SAMPLES = 12;
const MIN_VALIDATION_SAMPLES = 5;

const RECURRENT_FEATURES = [
  (row: TrainingDatasetRow) => relative(row.ohlcClose, row.referenceCloseRate),
  (row: TrainingDatasetRow) => numeric(row.referenceReturn1dPct),
  (row: TrainingDatasetRow) => numeric(row.referenceReturn3dPct),
  (row: TrainingDatasetRow) => numeric(row.referenceReturn5dPct),
  (row: TrainingDatasetRow) => numeric(row.referenceReturn10dPct),
  (row: TrainingDatasetRow) => numeric(row.referenceReturn20dPct),
  (row: TrainingDatasetRow) => numeric(row.referenceVolatility5dPct),
  (row: TrainingDatasetRow) => numeric(row.referenceVolatility10dPct),
  (row: TrainingDatasetRow) => numeric(row.referenceVolatility20dPct),
  (row: TrainingDatasetRow) => relative(row.sma5, row.ohlcClose),
  (row: TrainingDatasetRow) => relative(row.sma10, row.ohlcClose),
  (row: TrainingDatasetRow) => relative(row.sma20, row.ohlcClose),
  (row: TrainingDatasetRow) => relative(row.sma50, row.ohlcClose),
  (row: TrainingDatasetRow) => relative(row.ema12, row.ohlcClose),
  (row: TrainingDatasetRow) => relative(row.ema20, row.ohlcClose),
  (row: TrainingDatasetRow) => relative(row.ema26, row.ohlcClose),
  (row: TrainingDatasetRow) => relative(row.ema50, row.ohlcClose),
  (row: TrainingDatasetRow) => scaled(row.rsi14, 100),
  (row: TrainingDatasetRow) => scaled(row.stochasticK14, 100),
  (row: TrainingDatasetRow) => scaled(row.stochasticD3, 100),
  (row: TrainingDatasetRow) => scaled(row.adx14, 100),
  (row: TrainingDatasetRow) => relative(row.atr14, row.ohlcClose),
  (row: TrainingDatasetRow) => relative(row.bollingerLower20, row.ohlcClose),
  (row: TrainingDatasetRow) => relative(row.bollingerMiddle20, row.ohlcClose),
  (row: TrainingDatasetRow) => relative(row.bollingerUpper20, row.ohlcClose),
  (row: TrainingDatasetRow) => scaled(row.bollingerWidthPct, 100),
  (row: TrainingDatasetRow) => numeric(row.bollingerPercentB),
  (row: TrainingDatasetRow) => relative(row.macd12_26, row.ohlcClose),
  (row: TrainingDatasetRow) => relative(row.macdSignal9, row.ohlcClose),
  (row: TrainingDatasetRow) => relative(row.macdHistogram, row.ohlcClose),
  (row: TrainingDatasetRow) => relative(row.pivotPoint, row.ohlcClose),
  (row: TrainingDatasetRow) => relative(row.support1, row.ohlcClose),
  (row: TrainingDatasetRow) => relative(row.support2, row.ohlcClose),
  (row: TrainingDatasetRow) => relative(row.resistance1, row.ohlcClose),
  (row: TrainingDatasetRow) => relative(row.resistance2, row.ohlcClose),
] as const;

type SequenceSample = {
  inputs: number[][];
  endIndex: number;
  currentRate: number;
  targetRate: number;
};

type FeatureStats = { mean: number; scale: number };
type ModelValidation = {
  forecastReturnPct: number;
  rmse: number;
  mape: number;
  predictions: number[];
  errors: number[];
  actuals: number[];
};

function numeric(value: string | number | boolean | null): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function relative(value: string | number | boolean | null, base: string | number | boolean | null) {
  const numberValue = numeric(value);
  const baseValue = numeric(base);
  return numberValue !== null && baseValue !== null && baseValue !== 0
    ? numberValue / baseValue - 1
    : null;
}

function scaled(value: string | number | boolean | null, divisor: number) {
  const result = numeric(value);
  return result === null ? null : result / divisor;
}

function sampleFeatures(row: TrainingDatasetRow) {
  const values = RECURRENT_FEATURES.map(feature => feature(row));
  return values.every((value): value is number => value !== null && Number.isFinite(value))
    ? values
    : null;
}

function buildSamples(
  history: ReferencePoint[],
  rows: TrainingDatasetRow[],
  horizon: number,
): SequenceSample[] {
  const samples: SequenceSample[] = [];
  for (let endIndex = SEQUENCE_LENGTH - 1; endIndex + horizon < rows.length; endIndex += 1) {
    const windowRows = rows.slice(endIndex - SEQUENCE_LENGTH + 1, endIndex + 1);
    if (!windowRows.every(row => row.featureWindowReady)) continue;
    const inputs = windowRows.map(sampleFeatures)
      .filter((input): input is number[] => input !== null);
    if (inputs.length !== SEQUENCE_LENGTH) continue;

    const currentRate = history[endIndex].closeRate;
    const targetRate = history[endIndex + horizon].closeRate;
    if (currentRate <= 0 || targetRate <= 0) continue;
    samples.push({
      inputs,
      endIndex,
      currentRate,
      targetRate,
    });
  }
  return samples;
}

function featureStats(samples: SequenceSample[]): FeatureStats[] {
  const featureCount = RECURRENT_FEATURES.length;
  return Array.from({ length: featureCount }, (_, featureIndex) => {
    const values = samples.flatMap(sample => sample.inputs.map(row => row[featureIndex]));
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
    const standardDeviation = Math.sqrt(variance);
    return { mean, scale: standardDeviation > 1e-8 ? standardDeviation : 1 };
  });
}

function normalizeInputs(inputs: number[][], stats: FeatureStats[]) {
  return inputs.map(row => row.map((value, index) => (value - stats[index].mean) / stats[index].scale));
}

function rateFromReturn(currentRate: number, returnPct: number) {
  return currentRate * Math.exp(returnPct / 100);
}

function makeRecurrentModel(kind: "lstm" | "gru") {
  const model = tf.sequential();
  const recurrentOptions = {
    units: 16,
    inputShape: [SEQUENCE_LENGTH, RECURRENT_FEATURES.length],
    kernelInitializer: tf.initializers.glorotUniform({ seed: 11 }),
    recurrentInitializer: tf.initializers.orthogonal({ seed: 13 }),
  };
  model.add(kind === "lstm" ? tf.layers.lstm(recurrentOptions) : tf.layers.gru(recurrentOptions));
  model.add(tf.layers.dense({ units: 8, activation: "relu" }));
  model.add(tf.layers.dense({ units: 1 }));
  model.compile({ optimizer: tf.train.adam(0.005), loss: "meanSquaredError" });
  return model;
}

async function predict(model: tf.LayersModel, inputs: number[][][], batchSize: number) {
  const inputTensor = tf.tensor3d(inputs);
  try {
    const outputTensor = model.predict(inputTensor, { batchSize }) as tf.Tensor;
    try {
      return Array.from(await outputTensor.data());
    } finally {
      outputTensor.dispose();
    }
  } finally {
    inputTensor.dispose();
  }
}

async function trainRecurrentModel(
  kind: "lstm" | "gru",
  samples: SequenceSample[],
  trainCount: number,
  stats: FeatureStats[],
  currentInputs: number[][],
): Promise<ModelValidation> {
  const trainingSamples = samples.slice(0, trainCount);
  const validationSamples = samples.slice(trainCount);
  const targetMean = trainingSamples.reduce((sum, sample) =>
    sum + Math.log(sample.targetRate / sample.currentRate) * 100, 0) / trainingSamples.length;
  const targetVariance = trainingSamples.reduce((sum, sample) => {
    const target = Math.log(sample.targetRate / sample.currentRate) * 100;
    return sum + (target - targetMean) ** 2;
  }, 0) / trainingSamples.length;
  const targetScale = Math.max(Math.sqrt(targetVariance), 1e-6);
  const trainingInputs = trainingSamples.map(sample => normalizeInputs(sample.inputs, stats));
  const trainingTargets = trainingSamples.map(sample =>
    (Math.log(sample.targetRate / sample.currentRate) * 100 - targetMean) / targetScale,
  );
  const validationInputs = validationSamples.map(sample => normalizeInputs(sample.inputs, stats));
  const model = makeRecurrentModel(kind);
  const inputTensor = tf.tensor3d(trainingInputs);
  const targetTensor = tf.tensor2d(trainingTargets, [trainingTargets.length, 1]);

  try {
    await model.fit(inputTensor, targetTensor, {
      epochs: TRAINING_EPOCHS,
      batchSize: Math.min(32, trainingSamples.length),
      shuffle: false,
      verbose: 0,
    });

    const normalizedPredictions = await predict(model, validationInputs, validationSamples.length);
    const predictedReturns = normalizedPredictions.map(value => value * targetScale + targetMean);
    const predictions = predictedReturns.map((value, index) =>
      rateFromReturn(validationSamples[index].currentRate, value),
    );
    const errors = validationSamples.map((sample, index) => predictions[index] - sample.targetRate);
    const rmse = Math.sqrt(errors.reduce((sum, error) => sum + error ** 2, 0) / errors.length);
    const mape = validationSamples.reduce((sum, sample, index) =>
      sum + Math.abs(errors[index] / sample.targetRate), 0) / validationSamples.length * 100;
    const latestReturn = (await predict(model, [normalizeInputs(currentInputs, stats)], 1))[0] * targetScale + targetMean;

    return {
      forecastReturnPct: latestReturn,
      rmse,
      mape,
      predictions,
      errors,
      actuals: validationSamples.map(sample => sample.targetRate),
    };
  } finally {
    inputTensor.dispose();
    targetTensor.dispose();
    model.dispose();
  }
}

function regress(values: number[]) {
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
  return { slope, intercept: meanY - slope * meanX };
}

function trendValidation(history: ReferencePoint[], samples: SequenceSample[], horizon: number) {
  return samples.map(sample => {
    const window = history.slice(Math.max(0, sample.endIndex - 59), sample.endIndex + 1)
      .map(point => point.closeRate);
    const { slope, intercept } = regress(window);
    return Math.max(0.0001, intercept + slope * (window.length - 1 + horizon));
  });
}

function rmse(actuals: number[], predictions: number[]) {
  return Math.sqrt(actuals.reduce((sum, actual, index) => sum + (actual - predictions[index]) ** 2, 0) / actuals.length);
}

function mape(actuals: number[], predictions: number[]) {
  return actuals.reduce((sum, actual, index) => sum + Math.abs((actual - predictions[index]) / actual), 0)
    / actuals.length * 100;
}

function buildResult(
  model: ForecastModel,
  history: ReferencePoint[],
  horizon: number,
  recurrent: ModelValidation,
  trendResult?: ForecastResult,
  trendTestPredictions?: number[],
  secondRecurrent?: ModelValidation,
): ForecastResult {
  const currentRate = history[history.length - 1].closeRate;
  const actuals = recurrent.actuals;
  const components: Array<{ endpoint: number; validation: number[]; score: number }> = [];
  if (model === "hybrid" && trendResult && trendTestPredictions) {
    const trendRmse = rmse(actuals, trendTestPredictions);
    components.push({
      endpoint: trendResult.predictedEndRate,
      validation: trendTestPredictions,
      score: 1 / Math.max(trendRmse / currentRate, 1e-6),
    });
  }

  const recurrentEndpoints = recurrent.forecastReturnPct !== undefined
    ? [rateFromReturn(currentRate, recurrent.forecastReturnPct)]
    : [];
  const recurrentValidations = [recurrent];
  if (secondRecurrent) {
    recurrentEndpoints.push(rateFromReturn(currentRate, secondRecurrent.forecastReturnPct));
    recurrentValidations.push(secondRecurrent);
  }
  recurrentEndpoints.forEach((endpoint, componentIndex) => {
    const component = recurrentValidations[componentIndex];
    components.push({
      endpoint,
      validation: component.predictions,
      score: 1 / Math.max(component.rmse / currentRate, 1e-6),
    });
  });

  const totalScore = components.reduce((sum, component) => sum + component.score, 0);
  const weights = components.map(component => component.score / totalScore);
  const predictedEndRate = components.reduce((sum, component, index) =>
    sum + component.endpoint * weights[index], 0);
  const validationPredictions = actuals.map((_, index) =>
    components.reduce((sum, component, componentIndex) =>
      sum + component.validation[index] * weights[componentIndex], 0),
  );
  const forecastRmse = rmse(actuals, validationPredictions);
  const forecastMape = mape(actuals, validationPredictions);
  const lastDate = history[history.length - 1].observedAt;
  const predictions: ForecastPoint[] = Array.from({ length: horizon }, (_, index) => {
    const step = index + 1;
    const progress = step / horizon;
    const value = currentRate + (predictedEndRate - currentRate) * progress;
    const band = Math.max(forecastRmse * 1.96 * Math.sqrt(progress), currentRate * 0.0025);
    const date = new Date(lastDate);
    let remaining = step;
    while (remaining > 0) {
      date.setUTCDate(date.getUTCDate() + 1);
      if (date.getUTCDay() !== 0 && date.getUTCDay() !== 6) remaining -= 1;
    }
    return {
      date: date.toISOString(),
      value,
      low: Math.max(0.0001, value - band),
      high: value + band,
      kind: "forecast",
    };
  });
  const delta = (predictedEndRate - currentRate) / currentRate;
  const direction = delta > 0.001 ? "up" : delta < -0.001 ? "down" : "flat";
  const modelNames = model === "hybrid" ? "60-day trend + LSTM + GRU ensemble" : `${model.toUpperCase()} recurrent network`;
  const method = model === "hybrid"
    ? `${modelNames}; validation-error-weighted ensemble with 95% holdout band`
    : `${modelNames} with technical indicators; 95% chronological holdout band`;

  return {
    method,
    lookbackDays: Math.min(730, history.length),
    currentRate,
    predictedEndRate,
    direction,
    confidenceLow: predictions[0].low,
    confidenceHigh: predictions[0].high,
    rmse: forecastRmse,
    mape: forecastMape,
    assumptions: `A ${SEQUENCE_LENGTH}-observation sequence of lagged returns, realized volatility, moving-average distances, RSI, stochastic, ADX, ATR, Bollinger, MACD, and pivot features predicts the ${horizon}th future observed close. Inputs are standardized from the chronological training split only; the most recent 20% of target windows is held out for error estimates. The displayed daily path interpolates to the predicted endpoint. This is research output, not financial advice.`,
    predictions,
  };
}

export function getForecastMethod(model: ForecastModel) {
  switch (model) {
    case "trend":
      return "60-day ordinary least-squares trend with 95% residual band";
    case "lstm":
      return "LSTM recurrent network with technical indicators; 95% chronological holdout band";
    case "gru":
      return "GRU recurrent network with technical indicators; 95% chronological holdout band";
    case "hybrid":
      return "60-day trend + LSTM + GRU ensemble; validation-error-weighted ensemble with 95% holdout band";
  }
}

export async function calculateSequenceForecast(
  pair: string,
  history: ReferencePoint[],
  bars: DailyBar[],
  horizon: number,
  model: Exclude<ForecastModel, "trend">,
): Promise<ForecastResult> {
  const orderedHistory = [...history]
    .filter(point => Number.isFinite(point.closeRate) && point.closeRate > 0)
    .sort((a, b) => a.observedAt.getTime() - b.observedAt.getTime());
  const rows = buildTrainingDatasetRows(pair, orderedHistory, bars);
  const safeHorizon = Math.min(Math.max(Math.round(horizon), 7), 30);
  const samples = buildSamples(orderedHistory, rows, safeHorizon);
  const trainCount = Math.floor(samples.length * 0.8);
  if (trainCount < MIN_TRAINING_SAMPLES || samples.length - trainCount < MIN_VALIDATION_SAMPLES) {
    throw new Error(`Not enough aligned OHLC and reference-rate history for ${model.toUpperCase()} training. At least ${MIN_TRAINING_SAMPLES} training and ${MIN_VALIDATION_SAMPLES} chronological validation sequences are required; ${samples.length} are available.`);
  }

  await tf.setBackend("cpu");
  await tf.ready();
  const stats = featureStats(samples.slice(0, trainCount));
  const currentRows = rows.slice(-SEQUENCE_LENGTH);
  if (currentRows.length !== SEQUENCE_LENGTH || !currentRows.every(row => row.featureWindowReady)) {
    throw new Error("The latest aligned history does not have a complete technical-indicator input window.");
  }
  const currentInputs = currentRows.map(sampleFeatures)
    .filter((input): input is number[] => input !== null);
  if (currentInputs.length !== SEQUENCE_LENGTH) {
    throw new Error("The latest aligned history has missing technical-indicator inputs.");
  }
  const recurrentKind = model === "gru" ? "gru" : "lstm";
  const recurrent = await trainRecurrentModel(recurrentKind, samples, trainCount, stats, currentInputs);
  if (model !== "hybrid") {
    return buildResult(model, orderedHistory, safeHorizon, recurrent);
  }

  const secondRecurrent = await trainRecurrentModel("gru", samples, trainCount, stats, currentInputs);
  const trendResult = calculateForecast(orderedHistory, safeHorizon);
  const validationSamples = samples.slice(trainCount);
  const trendPredictions = trendValidation(orderedHistory, validationSamples, safeHorizon);
  return buildResult(model, orderedHistory, safeHorizon, recurrent, trendResult, trendPredictions, secondRecurrent);
}
