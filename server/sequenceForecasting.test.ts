import { describe, expect, it } from "vitest";
import { calculateSequenceForecast, getForecastMethod } from "./sequenceForecasting";
import type { DailyBar } from "./marketData";

const history = Array.from({ length: 180 }, (_, index) => {
  const observedAt = new Date(Date.UTC(2025, 0, index + 1));
  const closeRate = 1.1 + index * 0.0004 + Math.sin(index / 5) * 0.002;
  return { observedAt, closeRate, source: "test fixture" };
});

const bars: DailyBar[] = history.map((point, index) => {
  const close = point.closeRate + Math.cos(index / 7) * 0.0005;
  return {
    date: point.observedAt.toISOString().slice(0, 10),
    open: close - 0.0002,
    high: close + 0.001,
    low: close - 0.001,
    close,
    volume: null,
  };
});

describe("indicator-aware recurrent forecasts", () => {
  it.each(["lstm", "gru", "hybrid"] as const)("creates a validated %s forecast", async model => {
    const result = await calculateSequenceForecast("EURUSD", history, bars, 7, model);

    expect(result.method).toBe(getForecastMethod(model));
    expect(result.predictions).toHaveLength(7);
    expect(result.predictedEndRate).toBeGreaterThan(0);
    expect(Number.isFinite(result.rmse)).toBe(true);
    expect(Number.isFinite(result.mape)).toBe(true);
    expect(result.confidenceHigh).toBeGreaterThan(result.confidenceLow);
    expect(result.assumptions).toContain("RSI");
    expect(result.assumptions).toContain("chronological training split");
  }, 30000);

  it("reports when aligned history cannot form a useful training and validation split", async () => {
    await expect(calculateSequenceForecast("EURUSD", history.slice(0, 80), bars.slice(0, 80), 30, "lstm"))
      .rejects.toThrow(/Not enough aligned OHLC and reference-rate history/);
  });
});
