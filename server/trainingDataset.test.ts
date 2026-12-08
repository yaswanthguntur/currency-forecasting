import { describe, expect, it } from "vitest";
import { TRAINING_DATASET_COLUMNS, buildTrainingDatasetRows } from "./trainingDataset";
import type { DailyBar } from "./marketData";

const referenceHistory = Array.from({ length: 60 }, (_, index) => ({
  observedAt: new Date(Date.UTC(2026, 0, index + 1)),
  closeRate: 80 + index * 0.1,
  source: 'Frankfurter, "ECB"',
}));

const bars: DailyBar[] = referenceHistory.map((point, index) => ({
  date: point.observedAt.toISOString().slice(0, 10),
  open: point.closeRate - 0.05,
  high: point.closeRate + 0.3,
  low: point.closeRate - 0.3,
  close: point.closeRate + 0.02,
  volume: null,
}));

describe("buildTrainingDatasetRows", () => {
  it("exports 60+ labeled columns with OHLC, lagged features, and forward targets", () => {
    const rows = buildTrainingDatasetRows("USDINR", referenceHistory, bars);
    const row = rows[49];

    expect(TRAINING_DATASET_COLUMNS.length).toBeGreaterThanOrEqual(60);
    expect(rows).toHaveLength(referenceHistory.length);
    expect(row).toMatchObject({
      featureWindowReady: true,
      targetNextAvailable: true,
      ohlcOpen: bars[49].open,
      ohlcHigh: bars[49].high,
      ohlcLow: bars[49].low,
      ohlcClose: bars[49].close,
      referenceLag1: referenceHistory[48].closeRate,
      targetNextObservedCloseRate: referenceHistory[50].closeRate,
      target5thObservedCloseRate: referenceHistory[54].closeRate,
    });
    expect(row.referenceSource).toBe('Frankfurter, "ECB"');
  });

  it("keeps a row's input features independent of later OHLC bars", () => {
    const baseline = buildTrainingDatasetRows("USDINR", referenceHistory, bars)[49];
    const changedFuture = bars.map((bar, index) => index > 49
      ? { ...bar, high: bar.high + 50, low: bar.low + 50, close: bar.close + 50 }
      : bar);
    const revised = buildTrainingDatasetRows("USDINR", referenceHistory, changedFuture)[49];

    expect(revised.ema20).toBe(baseline.ema20);
    expect(revised.rsi14).toBe(baseline.rsi14);
    expect(revised.ohlcClose).toBe(baseline.ohlcClose);
    expect(revised.targetNextObservedCloseRate).toBe(baseline.targetNextObservedCloseRate);
  });
});
