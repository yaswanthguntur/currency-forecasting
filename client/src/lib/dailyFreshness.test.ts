import { describe, expect, it } from "vitest";
import { getUtcDayKey, hasUtcDayChanged } from "./dailyFreshness";

describe("daily freshness", () => {
  it("derives a stable UTC day key", () => {
    expect(getUtcDayKey(new Date("2026-09-01T23:59:59.000Z"))).toBe("2026-09-01");
    expect(getUtcDayKey(new Date("2026-09-02T00:00:00.000Z"))).toBe("2026-09-02");
  });

  it("detects a new UTC day", () => {
    expect(hasUtcDayChanged("2026-09-01", new Date("2026-09-02T08:00:00.000Z"))).toBe(true);
    expect(hasUtcDayChanged("2026-09-01", new Date("2026-09-01T08:00:00.000Z"))).toBe(false);
  });
});
