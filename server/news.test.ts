import { describe, expect, it, vi } from "vitest";
import { getPairNewsSentiment, scoreHeadline } from "./news";

describe("currency-relative news sentiment", () => {
  it("scores currency strength relative to the selected pair", () => {
    expect(scoreHeadline("US dollar strengthens while the rupee weakens", "USDINR")).toBe(1);
    expect(scoreHeadline("US dollar weakens while the rupee strengthens", "USDINR")).toBe(-1);
    expect(scoreHeadline("USD/INR breaks below 94.00", "USDINR")).toBe(-1);
    expect(scoreHeadline("Rupee strength pressures USD/INR", "USDINR")).toBe(-1);
    expect(scoreHeadline("Currency markets watch upcoming inflation data", "USDINR")).toBe(0);
  });

  it("loads and parses recent public RSS headlines without credentials", async () => {
    const publishedAt = new Date().toUTCString();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      text: async () => `<?xml version="1.0"?><rss><channel><item><title>US dollar strengthens while the rupee weakens - Example News</title><link>https://news.example/story</link><source>Example News</source><pubDate>${publishedAt}</pubDate></item><item><title>US dollar strengthens while the rupee weakens - Another News</title><link>https://news.example/duplicate</link><source>Another News</source><pubDate>${publishedAt}</pubDate></item></channel></rss>`,
    }));

    const result = await getPairNewsSentiment("USDINR");

    expect(result.pair).toBe("USDINR");
    expect(result.score).toBe(1);
    expect(result.articles).toHaveLength(1);
    expect(result.articles[0]).toMatchObject({ title: "US dollar strengthens while the rupee weakens - Example News", source: "Example News" });
    expect(result.articles[0].url).toBe("https://news.example/story");
    expect(fetch).toHaveBeenCalledOnce();
  });
});
