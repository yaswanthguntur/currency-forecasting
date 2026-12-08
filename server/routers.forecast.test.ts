import { beforeEach, describe, expect, it, vi } from "vitest";

const { loadHistoryMock, getLatestForecastMock, getForecastRunsMock, saveForecastRunMock } = vi.hoisted(() => ({ loadHistoryMock: vi.fn(), getLatestForecastMock: vi.fn(), getForecastRunsMock: vi.fn(), saveForecastRunMock: vi.fn().mockResolvedValue(undefined) }));

vi.mock("./currency", () => ({
  SUPPORTED_PAIRS: [{ value: "USDINR", label: "USD / INR", base: "USD", quote: "INR" }],
  getPair: (pair: string) => ({ value: pair, label: "USD / INR", base: "USD", quote: "INR" }),
  loadHistory: loadHistoryMock,
}));
vi.mock("./db", () => ({
  getLatestForecast: getLatestForecastMock,
  getForecastRuns: getForecastRunsMock,
  saveForecastRun: saveForecastRunMock,
}));

import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

function caller() {
  const ctx: TrpcContext = { user: null, req: { protocol: "https", headers: {} } as TrpcContext["req"], res: {} as TrpcContext["res"] };
  return appRouter.createCaller(ctx);
}

const storedRun = {
  id: 7, pair: "USDINR", horizonDays: 30, method: "60-day ordinary least-squares trend with 95% residual band", lookbackDays: 60,
  generatedAt: new Date(), latestObservationAt: new Date(), currentRate: 83, predictedEndRate: 84,
  direction: "up" as const, confidenceLow: 82, confidenceHigh: 86, rmse: 0.3, mape: 0.4,
  predictionsJson: JSON.stringify([{ date: "2026-08-01T00:00:00.000Z", value: 84, low: 82, high: 86, kind: "forecast" }]),
  assumptions: "stored assumptions",
};

describe("forecast cache and persistence", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getForecastRunsMock.mockResolvedValue([]);
    saveForecastRunMock.mockResolvedValue(undefined);
  });

  it("returns a recent stored run without fetching history", async () => {
    getLatestForecastMock.mockResolvedValue(storedRun);
    const result = await caller().forecast.get({ pair: "USDINR", horizon: 30, refresh: false });
    expect(result.cached).toBe(true);
    expect(result.predictions).toHaveLength(1);
    expect(getLatestForecastMock).toHaveBeenCalledWith("USDINR", 30, storedRun.method);
    expect(loadHistoryMock).not.toHaveBeenCalled();
  });

  it("uses a separate cache key for each selected model", async () => {
    const gruMethod = "GRU recurrent network with technical indicators; 95% chronological holdout band";
    getLatestForecastMock.mockImplementation((_pair: string, _horizon: number, method: string) =>
      Promise.resolve(method === gruMethod ? { ...storedRun, method: gruMethod } : undefined),
    );

    const result = await caller().forecast.get({ pair: "USDINR", horizon: 30, model: "gru", refresh: false });

    expect(getLatestForecastMock).toHaveBeenCalledWith("USDINR", 30, gruMethod);
    expect(result.method).toBe(gruMethod);
    expect(result.cached).toBe(true);
    expect(loadHistoryMock).not.toHaveBeenCalled();
  });

  it("regenerates and persists when the cached run is stale", async () => {
    getLatestForecastMock.mockResolvedValue({ ...storedRun, generatedAt: new Date(Date.now() - 8 * 60 * 60 * 1000) });
    loadHistoryMock.mockResolvedValue(Array.from({ length: 12 }, (_, index) => ({ observedAt: new Date(Date.UTC(2026, 0, index + 1)), closeRate: 83 + index * 0.1 })));
    const result = await caller().forecast.get({ pair: "USDINR", horizon: 30, refresh: false });
    expect(result.cached).toBe(false);
    expect(saveForecastRunMock).toHaveBeenCalledOnce();
  });

  it("generates and persists a fresh run when no cache exists", async () => {
    getLatestForecastMock.mockResolvedValue(undefined);
    loadHistoryMock.mockResolvedValue(Array.from({ length: 12 }, (_, index) => ({ observedAt: new Date(Date.UTC(2026, 0, index + 1)), closeRate: 83 + index * 0.1 })));
    const result = await caller().forecast.get({ pair: "USDINR", horizon: 7, refresh: true });
    expect(result.cached).toBe(false);
    expect(result.predictions).toHaveLength(7);
    expect(saveForecastRunMock).toHaveBeenCalledOnce();
    expect(saveForecastRunMock.mock.calls[0][0]).toMatchObject({ pair: "USDINR", horizonDays: 7 });
  });

  it("serializes stored forecast runs for the history view", async () => {
    getForecastRunsMock.mockResolvedValue([storedRun]);
    const result = await caller().forecast.runs({ pair: "USDINR", limit: 8 });
    expect(result).toHaveLength(1);
    expect(result[0].predictions[0].value).toBe(84);
  });
});
