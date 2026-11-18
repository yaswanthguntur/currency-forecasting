import { beforeEach, describe, expect, it, vi } from "vitest";
import { getMacroEvents } from "./events";

describe("macro event headlines", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("returns categorized recent macro headlines for a selected pair", async () => {
    const date = new Date().toUTCString();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      text: async () => `<rss><channel><item><title>RBI holds interest rates as inflation cools - Example</title><link>https://news.example/rbi</link><source>Example</source><pubDate>${date}</pubDate></item></channel></rss>`,
    }));

    const result = await getMacroEvents("USDINR");

    expect(result.headlines).toHaveLength(1);
    expect(result.headlines[0].category).toBe("Central bank & rates");
    expect(result.source).toContain("not a scheduled release calendar");
  });
});
