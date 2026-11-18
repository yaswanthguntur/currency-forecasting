import { describe, expect, it } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

function caller() {
  const ctx: TrpcContext = {
    user: null,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
  return appRouter.createCaller(ctx);
}

describe("market tRPC contracts", () => {
  it("returns the supported major currency pairs", async () => {
    const pairs = await caller().market.pairs();
    expect(pairs.map(pair => pair.value)).toContain("USDINR");
    expect(pairs.length).toBeGreaterThanOrEqual(4);
  });

  it("rejects malformed history input before database access", async () => {
    await expect(caller().market.history({ pair: "USD", days: 180 })).rejects.toThrow();
  });

  it("rejects unsupported pairs before fetching news", async () => {
    await expect(caller().market.newsSentiment({ pair: "AUDCAD" })).rejects.toThrow();
  });

  it("rejects unsupported pairs before loading gold data", async () => {
    await expect(caller().market.goldImpact({ pair: "AUDCAD" })).rejects.toThrow();
  });

  it("rejects unsupported pairs before loading market drivers", async () => {
    await expect(caller().market.drivers({ pair: "AUDCAD" })).rejects.toThrow();
  });

  it("rejects unsupported pairs before loading macro headlines", async () => {
    await expect(caller().market.macroEvents({ pair: "AUDCAD" })).rejects.toThrow();
  });

  it("rejects unsupported pairs before loading intraday data", async () => {
    await expect(caller().market.intraday({ pair: "AUDCAD" })).rejects.toThrow();
  });

  it("rejects forecast horizons outside the supported range", async () => {
    await expect(caller().forecast.get({ pair: "USDINR", horizon: 31, refresh: false })).rejects.toThrow();
  });

  it("rejects malformed refresh input", async () => {
    await expect(caller().forecast.refresh({ pair: "USD", horizon: 30 })).rejects.toThrow();
  });
});
