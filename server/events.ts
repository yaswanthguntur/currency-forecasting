import { getPair } from "./currency";

const CACHE_MS = 15 * 60 * 1000;
const MAX_EVENTS = 12;

const currencyNames: Record<string, string[]> = {
  USD: ["US dollar", "Federal Reserve", "Fed"],
  EUR: ["euro", "ECB", "eurozone"],
  GBP: ["pound", "Bank of England"],
  JPY: ["yen", "Bank of Japan"],
  INR: ["rupee", "India", "RBI"],
};

const categories = [
  { category: "Central bank & rates", pattern: /\b(central bank|interest rate|rate cut|rate hike|monetary policy|federal reserve|fed\b|ecb\b|rbi\b|bank of england|bank of japan|hawkish|dovish)\b/i },
  { category: "Inflation", pattern: /\b(inflation|cpi|consumer price|producer price|pce|price pressure)\b/i },
  { category: "Employment", pattern: /\b(employment|jobs report|payrolls|unemployment|wages|labor market|labour market)\b/i },
  { category: "Growth & GDP", pattern: /\b(gdp|growth|recession|economic output|business activity|pmi)\b/i },
  { category: "Oil & commodities", pattern: /\b(oil|crude|energy|gold|commodity|commodities)\b/i },
  { category: "Trade & capital flows", pattern: /\b(trade|tariff|capital flow|foreign investment|equity inflow|exports|imports)\b/i },
  { category: "Geopolitics & risk", pattern: /\b(war|sanctions|conflict|geopolitical|risk-off|safe haven|political)\b/i },
] as const;

export type MacroEventHeadline = {
  title: string;
  url: string;
  source: string;
  publishedAt: string;
  category: string;
};

export type MacroEventsResult = {
  pair: string;
  source: string;
  fetchedAt: string;
  stale: boolean;
  headlines: MacroEventHeadline[];
};

const cache = new Map<string, { fetchedAt: number; result: MacroEventsResult }>();

function decodeXml(value: string) {
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'");
}

function readTag(xml: string, tag: string) {
  const found = xml.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return found ? decodeXml(found[1].trim()) : "";
}

function parseHeadlines(xml: string) {
  const results: Array<Omit<MacroEventHeadline, "category">> = [];
  const itemPattern = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;
  while ((match = itemPattern.exec(xml)) && results.length < MAX_EVENTS * 3) {
    const item = match[1];
    const title = readTag(item, "title");
    const url = readTag(item, "link");
    const date = new Date(readTag(item, "pubDate"));
    if (!title || !url.startsWith("https://") || !Number.isFinite(date.getTime())) continue;
    let source = readTag(item, "source");
    if (!source) {
      try { source = new URL(url).hostname.replace(/^www\./, ""); }
      catch { source = "News source"; }
    }
    results.push({ title, url, source, publishedAt: date.toISOString() });
  }
  return results;
}

function classify(title: string) {
  return categories.find(item => item.pattern.test(title))?.category ?? "Currency markets";
}

export async function getMacroEvents(pairValue: string): Promise<MacroEventsResult> {
  const pair = getPair(pairValue);
  const cached = cache.get(pair.value);
  if (cached && Date.now() - cached.fetchedAt < CACHE_MS) return { ...cached.result, stale: false };

  const aliases = Array.from(new Set([...(currencyNames[pair.base] ?? []), ...(currencyNames[pair.quote] ?? [])]));
  const query = `(${aliases.map(name => `"${name}"`).join(" OR ")}) (inflation OR "interest rate" OR central bank OR GDP OR employment OR oil OR trade) when:7d`;
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
  try {
    const response = await fetch(url, {
      headers: { accept: "application/rss+xml, application/xml, text/xml" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Macro-events news feed unavailable (${response.status})`);
    const seen = new Set<string>();
    const headlines = parseHeadlines(await response.text()).filter(item => {
      const key = item.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, MAX_EVENTS).map(item => ({ ...item, category: classify(item.title) }));
    const fetchedAt = Date.now();
    const result = {
      pair: pair.value,
      source: "Google News RSS search · recent reported headlines, not a scheduled release calendar",
      fetchedAt: new Date(fetchedAt).toISOString(),
      stale: false,
      headlines,
    };
    cache.set(pair.value, { fetchedAt, result });
    return result;
  } catch (error) {
    if (cached) return { ...cached.result, stale: true };
    throw error;
  }
}
