import { describe, expect, it } from "vitest";
import { calculateYearOverYear, parseFredCsv } from "./macroIndicators";

describe("macro indicator data parsing", () => {
  it("parses valid observations and skips missing or non-numeric entries", () => {
    expect(parseFredCsv("\uFEFFobservation_date,VALUE\n2025-01-01,100\n2025-02-01,\n2025-03-01,105")).toEqual([
      { date: "2025-01-01", value: 100 },
      { date: "2025-03-01", value: 105 },
    ]);
  });

  it("calculates year-over-year CPI only when a comparable month exists", () => {
    const result = calculateYearOverYear([
      { date: "2025-09-01", value: 99 },
      { date: "2025-02-01", value: 100 },
      { date: "2025-11-01", value: 102 },
      { date: "2026-02-01", value: 104 },
      { date: "2026-10-01", value: 110 },
    ]);
    expect(result).toMatchObject({ date: "2026-02-01" });
    expect(result?.value).toBeCloseTo(4);
    expect(calculateYearOverYear([{ date: "2026-02-01", value: 104 }])).toBeNull();
  });
});
