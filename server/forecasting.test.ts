import { describe, expect, it } from "vitest";
import { calculateForecast } from "./forecasting";
import { getPair } from "./currency";

describe("calculateForecast", () => {
  it("creates a reproducible upward business-day forecast", () => {
    const history = Array.from({ length: 90 }, (_, index) => ({
      observedAt: new Date(Date.UTC(2026, 0, 1 + index)),
      closeRate: 83 + index * 0.03,
    }));
    const result = calculateForecast(history, 30);
    expect(result.method).toContain("ordinary least-squares");
    expect(result.lookbackDays).toBe(60);
    expect(result.predictions).toHaveLength(30);
    expect(result.predictedEndRate).toBeGreaterThan(result.currentRate);
    expect(result.direction).toBe("up");
    expect(result.confidenceHigh).toBeGreaterThan(result.confidenceLow);
    expect(result.rmse).toBeGreaterThanOrEqual(0);
    expect(result.mape).toBeGreaterThanOrEqual(0);
    expect(result.predictions.every(point => point.kind === "forecast")).toBe(true);
  });

  it("rejects insufficient observations", () => {
    expect(() => calculateForecast([{ observedAt: new Date(), closeRate: 83 }], 7)).toThrow(/eight observations/);
  });
});

describe("currency pairs", () => {
  it("normalizes and validates supported pairs", () => {
    expect(getPair("usdinr")).toMatchObject({ value: "USDINR", base: "USD", quote: "INR" });
    expect(() => getPair("ABCXYZ")).toThrow(/Unsupported currency pair/);
  });
});
