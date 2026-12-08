import { describe, expect, it } from "vitest";
import { formatDatasetCsv } from "./dataset";
import { buildTrainingDatasetRows, TRAINING_DATASET_COLUMNS } from "./trainingDataset";
import type { DailyBar } from "./marketData";

describe("formatDatasetCsv", () => {
  it("writes the complete feature header and safely quotes source values", () => {
    const observedAt = new Date("2026-12-04T00:00:00.000Z");
    const referenceHistory = [{
      observedAt,
      closeRate: 92.5,
      source: 'Frankfurter, "ECB"',
    }];
    const bars: DailyBar[] = [{
      date: "2026-12-04",
      open: 92.4,
      high: 92.7,
      low: 92.3,
      close: 92.5,
      volume: null,
    }];
    const csv = formatDatasetCsv(buildTrainingDatasetRows("USDINR", referenceHistory, bars));
    const header = csv.slice(1, csv.indexOf("\r\n"));

    expect(TRAINING_DATASET_COLUMNS.length).toBeGreaterThanOrEqual(60);
    expect(header.split(",")).toHaveLength(TRAINING_DATASET_COLUMNS.length);
    expect(header).toContain("ohlcOpen,ohlcHigh,ohlcLow,ohlcClose");
    expect(header).toContain("targetNextObservedCloseRate");
    expect(csv).toContain('"Frankfurter, ""ECB"""');
    expect(csv).toContain("2026-12-04");
  });
});
