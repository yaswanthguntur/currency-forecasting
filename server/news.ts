import { getPair } from "./currency";

const NEWS_CACHE_MS = 15 * 60 * 1000;
const MAX_ARTICLES = 12;

const currencyAliases: Record<string, string[]> = {
  USD: ["usd", "us dollar", "u.s. dollar", "dollar", "federal reserve", "fed"],
  EUR: ["eur", "euro", "european central bank", "ecb", "eurozone"],
  GBP: ["gbp", "pound", "sterling", "bank of england", "boe"],
  JPY: ["jpy", "yen", "bank of japan", "boj"],
  INR: ["inr", "rupee", "india", "reserve bank of india", "rbi"],
};

const positiveMovement = /\b(strength|strengthens?|stronger|gains?|rall(?:y|ies|ied)|appreciates?|firms?|surges?|climbs?|rises?|higher)\b/gi;
const negativeMovement = /\b(weakness|weakens?|weaker|falls?|slips?|drops?|slides?|sinks?|depreciates?|tumbles?|lower)\b/gi;

export type NewsArticle = {
  title: string;
  url: string;
  source: string;
  publishedAt: string;
  score: number;
};

export type PairNewsSentiment = {
  pair: string;
  base: string;
  quote: string;
  score: number;
  bias: "base" | "quote" | "neutral";
  confidence: number;
  analyzedAt: string;
  stale: boolean;
  articles: NewsArticle[];
};

type CachedSentiment = { fetchedAt: number; result: PairNewsSentiment };
const cache = new Map<string, CachedSentiment>();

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

function tagText(xml: string, tag: string) {
  const match = xml.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
  return match ? decodeXml(match[1].trim()) : "";
}

function parseFeed(xml: string) {
  const articles: Array<{ title: string; url: string; source: string; publishedAt: Date }> = [];
  const itemPattern = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;
  while ((match = itemPattern.exec(xml)) && articles.length < MAX_ARTICLES) {
    const item = match[1];
    const title = tagText(item, "title");
    const url = tagText(item, "link");
    const publishedAt = new Date(tagText(item, "pubDate"));
    let source = tagText(item, "source");
    if (!source) {
      try {
        source = new URL(url).hostname.replace(/^www\./, "");
      } catch {
        source = "News source";
      }
    }
    if (title && url.startsWith("https://") && Number.isFinite(publishedAt.getTime())) {
      articles.push({ title, url, source, publishedAt });
    }
  }
  return articles;
}

function deduplicateArticles<T extends { title: string; source: string }>(articles: T[]) {
  const seen = new Set<string>();
  return articles.filter(article => {
    const withoutPublisher = article.title.replace(/\s+[-–|]\s+[^-–|]+$/, "");
    const key = withoutPublisher.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, MAX_ARTICLES);
}

function currencyStrength(title: string, currency: string) {
  const aliases = currencyAliases[currency] ?? [currency.toLowerCase()];
  let best: { score: number; distance: number } | undefined;

  for (const alias of aliases) {
    const aliasPattern = new RegExp(`\\b${alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")}\\b`, "gi");
    let aliasMatch: RegExpExecArray | null;
    while ((aliasMatch = aliasPattern.exec(title))) {
      const entityIndex = aliasMatch.index;
      for (const [pattern, score] of [[positiveMovement, 1], [negativeMovement, -1]] as const) {
        pattern.lastIndex = 0;
        let movement: RegExpExecArray | null;
        while ((movement = pattern.exec(title))) {
          const movementIndex = movement.index;
          const distance = Math.abs(entityIndex - movementIndex);
          if (distance <= 24 && (!best || distance < best.distance)) best = { score, distance };
        }
      }
    }
  }
  return best?.score ?? 0;
}

export function scoreHeadline(title: string, pairValue: string) {
  const pair = getPair(pairValue);
  const pairPattern = new RegExp(`\\b${pair.base}\\s*[/ -]\\s*${pair.quote}\\b`, "i");
  const pairMatch = pairPattern.exec(title);
  if (pairMatch) {
    const afterPair = title.slice(pairMatch.index + pairMatch[0].length, pairMatch.index + pairMatch[0].length + 48);
    if (/\b(?:breaks?|moves?)\s+(?:above|over)\b/i.test(afterPair)) return 1;
    if (/\b(?:breaks?|moves?)\s+(?:below|under)\b/i.test(afterPair)) return -1;
    positiveMovement.lastIndex = 0;
    if (positiveMovement.test(afterPair)) return 1;
    negativeMovement.lastIndex = 0;
    if (negativeMovement.test(afterPair)) return -1;
  }

  const pairCurrenciesRemoved = pairMatch
    ? title.slice(0, pairMatch.index) + " ".repeat(pairMatch[0].length) + title.slice(pairMatch.index + pairMatch[0].length)
    : title;
  const baseStrength = currencyStrength(pairCurrenciesRemoved, pair.base);
  const quoteStrength = currencyStrength(pairCurrenciesRemoved, pair.quote);
  if (baseStrength && quoteStrength) return Math.sign(baseStrength - quoteStrength);
  if (baseStrength) return baseStrength;
  if (quoteStrength) return -quoteStrength;
  return 0;
}

function buildResult(pairValue: string, fetchedAt: number, articles: NewsArticle[], stale: boolean): PairNewsSentiment {
  const pair = getPair(pairValue);
  const now = Date.now();
  const weighted = articles.reduce((result, article) => {
    const ageDays = Math.max(0, (now - new Date(article.publishedAt).getTime()) / 86_400_000);
    const weight = Math.exp(-ageDays / 3);
    result.total += article.score * weight;
    result.weight += weight;
    result.decisive += Math.abs(article.score) * weight;
    return result;
  }, { total: 0, weight: 0, decisive: 0 });
  const score = weighted.weight ? weighted.total / weighted.weight : 0;
  return {
    pair: pair.value,
    base: pair.base,
    quote: pair.quote,
    score,
    bias: score > 0.1 ? "base" : score < -0.1 ? "quote" : "neutral",
    confidence: weighted.weight ? Math.min(1, weighted.decisive / weighted.weight) * Math.min(1, articles.length / 8) : 0,
    analyzedAt: new Date(fetchedAt).toISOString(),
    stale,
    articles,
  };
}

export async function getPairNewsSentiment(pairValue: string): Promise<PairNewsSentiment> {
  const pair = getPair(pairValue);
  const cached = cache.get(pair.value);
  if (cached && Date.now() - cached.fetchedAt < NEWS_CACHE_MS) {
    return { ...cached.result, stale: false };
  }

  const query = `"${pair.base}/${pair.quote}" OR "${pair.base} ${pair.quote}" when:7d`;
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
  try {
    const response = await fetch(url, {
      headers: { accept: "application/rss+xml, application/xml, text/xml" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`News feed unavailable (${response.status})`);
    const articles = deduplicateArticles(parseFeed(await response.text())).map(article => ({
      ...article,
      publishedAt: article.publishedAt.toISOString(),
      score: scoreHeadline(article.title, pair.value),
    }));
    const result = buildResult(pair.value, Date.now(), articles, false);
    cache.set(pair.value, { fetchedAt: Date.now(), result });
    return result;
  } catch (error) {
    if (cached) return { ...cached.result, stale: true };
    throw error;
  }
}
