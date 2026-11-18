import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadIntraday } from "./intraday";

describe("intraday FX data", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("maps Yahoo candles to the supported currency pair", async () => {
    const now = Math.floor(Date.now() / 1000);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        chart: { result: [{
          timestamp: [now - 900, now],
          indicators: { quote: [{ close: [94.1, 94.2] }] },
        }] },
      }),
    }));

    const result = await loadIntraday("EURUSD");

    expect(result).toMatchObject({ pair: "EURUSD", interval: "15-minute", latestRate: 94.2 });
    expect(result.candles).toHaveLength(2);
    expect(fetch).toHaveBeenCalledOnce();
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toContain("EURUSD%3DX");
  });

  it("rejects malformed or unavailable upstream prices", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ chart: { result: [] } }) }));
    await expect(loadIntraday("USDINR")).rejects.toThrow("Intraday FX history is unavailable");
  });
});
