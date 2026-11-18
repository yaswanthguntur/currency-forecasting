import { describe, expect, it } from "vitest";
import { analyzeMarketDrivers } from "./drivers";

describe("cross-market driver analysis", () => {
  it("calculates lagged driver correlations from matched FX and asset sessions", async () => {
    const fxHistory: Array<{ observedAt: Date; closeRate: number }> = [];
    const gold: Array<{ date: string; close: number }> = [];
    const oil: Array<{ date: string; close: number }> = [];
    const dollarIndex: Array<{ date: string; close: number }> = [];
    let rate = 90;
    for (let index = 0; index < 120; index += 1) {
      const observedAt = new Date(Date.UTC(2026, 0, index + 1));
      const date = observedAt.toISOString().slice(0, 10);
      rate *= 1 + (index % 7 - 3) * 0.0002;
      fxHistory.push({ observedAt, closeRate: rate });
      gold.push({ date, close: 2_000 + index * 3 });
      oil.push({ date, close: 70 + index * 0.1 });
      dollarIndex.push({ date, close: 100 + index * 0.02 });
    }

    const result = await analyzeMarketDrivers("USDINR", fxHistory, { gold, oil, dollarIndex });

    expect(result.drivers.map(driver => driver.key)).toEqual(["gold", "oil", "dollarIndex"]);
    expect(result.drivers.every(driver => driver.observations > 100)).toBe(true);
    expect(result.drivers.every(driver => driver.asOf === "2026-04-30")).toBe(true);
  });
});
