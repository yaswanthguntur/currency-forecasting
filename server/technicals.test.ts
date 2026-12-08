import { describe, expect, it } from "vitest";
import { calculateTechnicalIndicators } from "./technicals";

const bars = Array.from({ length: 60 }, (_, index) => {
  const close = 80 + index * 0.1;
  return {
    date: new Date(Date.UTC(2026, 0, index + 1)).toISOString().slice(0, 10),
    open: close - 0.05,
    high: close + 0.2,
    low: close - 0.2,
    close,
  };
});

describe("calculateTechnicalIndicators", () => {
  it("calculates every requested indicator from sorted daily OHLC data", () => {
    const result = calculateTechnicalIndicators("USDINR", bars.slice().reverse());
    expect(result).toMatchObject({ pair: "USDINR", asOf: bars[bars.length - 1].date });
    expect(result.ema20).toBeGreaterThan(result.ema50);
    expect(result.rsi14).toBeGreaterThan(50);
    expect(result.stochasticK).toBeGreaterThan(0);
    expect(result.stochasticK).toBeLessThanOrEqual(100);
    expect(result.stochasticD).toBeGreaterThan(0);
    expect(result.adx14).toBeGreaterThanOrEqual(0);
    expect(result.adx14).toBeLessThanOrEqual(100);
    expect(result.atr14).toBeGreaterThan(0);
    expect(result.bollinger.upper).toBeGreaterThan(result.bollinger.middle);
    expect(result.bollinger.middle).toBeGreaterThan(result.bollinger.lower);
    expect(result.pivot.resistance1).toBeGreaterThan(result.pivot.pivot);
    expect(result.pivot.pivot).toBeGreaterThan(result.pivot.support1);
  });

  it("rejects history that cannot support the full indicator set", () => {
    expect(() => calculateTechnicalIndicators("USDINR", bars.slice(0, 10))).toThrow(/daily OHLC bars/);
  });
});
