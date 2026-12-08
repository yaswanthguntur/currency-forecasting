import { beforeEach, describe, expect, it, vi } from "vitest";

const storedRows = [{ id: 1, pair: "USDINR", baseCurrency: "USD", quoteCurrency: "INR", observedAt: new Date("2026-07-30T00:00:00.000Z"), closeRate: 95.69, source: "stored", createdAt: new Date() }];
const { getDbMock } = vi.hoisted(() => ({ getDbMock: vi.fn() }));
vi.mock("./db", () => ({ getDb: getDbMock }));

import { fetchReferenceHistory, loadHistory } from "./currency";

describe("loadHistory fallback", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    getDbMock.mockClear();
    getDbMock.mockReturnValue({
      select: () => ({
        from: () => ({
          where: () => ({
            orderBy: async () => storedRows,
          }),
        }),
      }),
    });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("upstream unavailable")));
  });

  it("returns stored observations when the upstream request fails", async () => {
    const result = await loadHistory("USDINR", 180);
    expect(result).toHaveLength(1);
    expect(result[0].closeRate).toBe(95.69);
    expect(result[0].source).toBe("stored");
  });

  it("uses live observations when database access is denied", async () => {
    const rates = Object.fromEntries(Array.from({ length: 10 }, (_, index) => {
      const date = new Date(Date.now() - (10 - index) * 86_400_000).toISOString().slice(0, 10);
      return [date, { INR: 90 + index }];
    }));
    getDbMock.mockReturnValue({
      select: () => ({
        from: () => ({
          where: () => ({
            orderBy: () => Promise.reject(new Error("database access denied")),
          }),
        }),
      }),
      insert: () => ({
        values: () => Promise.reject(new Error("database access denied")),
      }),
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ rates }),
    }));
    vi.spyOn(console, "warn").mockImplementation(() => undefined);

    const result = await loadHistory("USDINR", 180);

    expect(result).toHaveLength(10);
    expect(result[0].closeRate).toBe(90);
    expect(result[9].closeRate).toBe(99);
  });

  it("fetches dataset history without accessing the database", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ rates: { "2026-07-30": { INR: 95.69 } } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchReferenceHistory("USDINR", 730);

    expect(getDbMock).not.toHaveBeenCalled();
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      pair: "USDINR",
      closeRate: 95.69,
      source: "Frankfurter / ECB reference rates",
    });
  });
});
