import { describe, expect, it } from "vitest";
import { analyzeGoldImpact } from "./gold";

describe("gold-factor impact analysis", () => {
  it("reports lagged correlation and compares price-only with gold-enhanced forecasts out of sample", async () => {
    const fxHistory: Array<{ observedAt: Date; closeRate: number }> = [];
    const goldHistory: Array<{ date: string; close: number }> = [];
    let gold = 2_000;
    let rate = 90;
    let previousGoldReturn = 0;
    for (let index = 0; index < 240; index += 1) {
      const observedAt = new Date(Date.UTC(2025, 0, index + 1));
      const goldReturn = ((index % 13) - 6) * 0.0007;
      if (index) {
        rate *= 1 + 0.0001 + previousGoldReturn * 0.45 + (index % 5 - 2) * 0.00005;
        gold *= 1 + goldReturn;
      }
      fxHistory.push({ observedAt, closeRate: rate });
      goldHistory.push({ date: observedAt.toISOString().slice(0, 10), close: gold });
      previousGoldReturn = goldReturn;
    }

    const result = await analyzeGoldImpact("USDINR", fxHistory, goldHistory);

    expect(result.alignedDays).toBe(240);
    expect(result.correlationDays).toBe(238);
    expect(result.laggedCorrelation).not.toBeNull();
    expect(result.backtest?.sampleDays).toBeGreaterThanOrEqual(60);
    expect(result.backtest?.baseline.rmseBps).toBeGreaterThanOrEqual(0);
    expect(result.backtest?.withGold.directionAccuracyPct).toBeGreaterThanOrEqual(0);
    expect(result.goldPriceUsdPerOunce).toBeGreaterThan(0);
  });

  it("does not claim backtest accuracy when the matched history is too short", async () => {
    const start = Date.UTC(2026, 0, 1);
    const fxHistory = Array.from({ length: 100 }, (_, index) => ({
      observedAt: new Date(start + index * 86_400_000),
      closeRate: 90 + index / 100,
    }));
    const goldHistory = fxHistory.map(point => ({
      date: point.observedAt.toISOString().slice(0, 10),
      close: 2_000 + point.closeRate,
    }));

    const result = await analyzeGoldImpact("EURUSD", fxHistory, goldHistory);

    expect(result.backtest).toBeNull();
  });
});
