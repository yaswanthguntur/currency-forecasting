export type ForecastPoint = {
  date: string;
  value: number;
  low: number;
  high: number;
  kind: "actual" | "forecast";
};

export type ForecastModel = "trend" | "lstm" | "gru" | "hybrid";

export type ForecastResult = {
  method: string;
  lookbackDays: number;
  currentRate: number;
  predictedEndRate: number;
  direction: "up" | "down" | "flat";
  confidenceLow: number;
  confidenceHigh: number;
  rmse: number;
  mape: number;
  assumptions: string;
  predictions: ForecastPoint[];
};

type HistoryItem = { observedAt: Date; closeRate: number };

function businessDate(from: Date, offset: number) {
  const date = new Date(from);
  let remaining = offset;
  while (remaining > 0) {
    date.setUTCDate(date.getUTCDate() + 1);
    const day = date.getUTCDay();
    if (day !== 0 && day !== 6) remaining -= 1;
  }
  return date;
}

function regression(values: number[]) {
  const n = values.length;
  const meanX = (n - 1) / 2;
  const meanY = values.reduce((sum, value) => sum + value, 0) / n;
  let numerator = 0;
  let denominator = 0;
  values.forEach((value, index) => {
    numerator += (index - meanX) * (value - meanY);
    denominator += (index - meanX) ** 2;
  });
  const slope = denominator ? numerator / denominator : 0;
  return { slope, intercept: meanY - slope * meanX };
}

export function calculateForecast(history: HistoryItem[], horizon: number): ForecastResult {
  const clean = history.filter(item => Number.isFinite(item.closeRate) && item.closeRate > 0)
    .sort((a, b) => a.observedAt.getTime() - b.observedAt.getTime());
  if (clean.length < 8) throw new Error("At least eight observations are required to calculate a forecast.");

  const safeHorizon = Math.min(Math.max(Math.round(horizon), 7), 30);
  const lookbackDays = Math.min(60, clean.length);
  const values = clean.slice(-lookbackDays).map(item => item.closeRate);
  const { slope, intercept } = regression(values);
  const currentRate = values[values.length - 1];
  const fitted = values.map((_, index) => intercept + slope * index);
  const residuals = values.map((value, index) => value - fitted[index]);
  const residualStd = Math.sqrt(residuals.reduce((sum, value) => sum + value ** 2, 0) / Math.max(1, residuals.length - 2));

  const validation = values.slice(1).map((actual, index) => {
    const window = values.slice(Math.max(0, index - 20), index + 1);
    return regression(window).intercept + regression(window).slope * window.length;
  });
  const actuals = values.slice(1);
  const rmse = Math.sqrt(actuals.reduce((sum, actual, index) => sum + (actual - validation[index]) ** 2, 0) / actuals.length);
  const mape = actuals.reduce((sum, actual, index) => sum + Math.abs((actual - validation[index]) / actual), 0) / actuals.length * 100;

  const lastDate = clean[clean.length - 1].observedAt;
  const predictions: ForecastPoint[] = Array.from({ length: safeHorizon }, (_, index) => {
    const step = index + 1;
    const value = Math.max(0.0001, intercept + slope * (values.length - 1 + step));
    const band = Math.max(residualStd * 1.96 * Math.sqrt(step), currentRate * 0.0025);
    return {
      date: businessDate(lastDate, step).toISOString(),
      value,
      low: Math.max(0.0001, value - band),
      high: value + band,
      kind: "forecast" as const,
    };
  });
  const predictedEndRate = predictions[predictions.length - 1].value;
  const delta = (predictedEndRate - currentRate) / currentRate;
  const direction = delta > 0.001 ? "up" : delta < -0.001 ? "down" : "flat";

  return {
    method: "60-day ordinary least-squares trend with 95% residual band",
    lookbackDays,
    currentRate,
    predictedEndRate,
    direction,
    confidenceLow: predictions[0].low,
    confidenceHigh: predictions[0].high,
    rmse,
    mape,
    assumptions: "Uses the most recent observations, projects a linear trend across business days, and widens the interval with forecast distance. It does not model macroeconomic announcements, intervention, liquidity, or regime changes.",
    predictions,
  };
}
