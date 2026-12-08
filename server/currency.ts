import { and, asc, desc, eq, gte } from "drizzle-orm";
import { exchangeRateObservations, type ExchangeRateObservation } from "../drizzle/schema";
import { getDb } from "./db";

export type SupportedPair = {
  value: string;
  label: string;
  base: string;
  quote: string;
};

export const SUPPORTED_PAIRS: SupportedPair[] = [
  { value: "USDINR", label: "USD / INR", base: "USD", quote: "INR" },
  { value: "EURINR", label: "EUR / INR", base: "EUR", quote: "INR" },
  { value: "GBPINR", label: "GBP / INR", base: "GBP", quote: "INR" },
  { value: "JPYINR", label: "JPY / INR", base: "JPY", quote: "INR" },
  { value: "EURUSD", label: "EUR / USD", base: "EUR", quote: "USD" },
];

const SOURCE = "Frankfurter / ECB reference rates";

export function getPair(pair: string): SupportedPair {
  const found = SUPPORTED_PAIRS.find(item => item.value === pair.toUpperCase());
  if (!found) throw new Error(`Unsupported currency pair: ${pair}`);
  return found;
}

function isoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

export async function fetchReferenceHistory(pairValue: string, days = 180) {
  const pair = getPair(pairValue);
  const safeDays = Math.min(Math.max(Math.round(days), 30), 730);
  const start = new Date(Date.now() - safeDays * 86_400_000);
  const end = new Date();
  const response = await fetch(`https://api.frankfurter.app/${isoDate(start)}..${isoDate(end)}?from=${pair.base}&to=${pair.quote}`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Upstream rates unavailable (${response.status})`);
  const payload = await response.json() as { rates?: Record<string, Record<string, number>> };
  return Object.entries(payload.rates ?? {})
    .map(([date, values]) => ({
      pair: pair.value,
      baseCurrency: pair.base,
      quoteCurrency: pair.quote,
      observedAt: new Date(`${date}T00:00:00.000Z`),
      closeRate: Number(values[pair.quote]),
      source: SOURCE,
    }))
    .filter(item => Number.isFinite(item.closeRate));
}

export async function loadHistory(pairValue: string, days = 180) {
  const pair = getPair(pairValue);
  const safeDays = Math.min(Math.max(Math.round(days), 30), 730);
  const start = new Date(Date.now() - safeDays * 86_400_000);
  const db = await getDb();
  let stored: ExchangeRateObservation[] = [];
  if (db) {
    try {
      stored = await db.select().from(exchangeRateObservations)
        .where(and(eq(exchangeRateObservations.pair, pair.value), gte(exchangeRateObservations.observedAt, start)))
        .orderBy(asc(exchangeRateObservations.observedAt));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      console.warn(`[Database] Reading exchange-rate observations failed; using live rates: ${reason}`);
    }
  }

  try {
    const live = await fetchReferenceHistory(pair.value, safeDays);

    if (db && live.length) {
      const existingDates = new Set(stored.map(item => isoDate(item.observedAt)));
      const missing = live.filter(item => !existingDates.has(isoDate(item.observedAt)));
      if (missing.length) {
        try {
          await db.insert(exchangeRateObservations).values(missing);
        } catch (error) {
          const reason = error instanceof Error ? error.message : String(error);
          console.warn(`[Database] Saving exchange-rate observations failed; using live rates: ${reason}`);
        }
      }
      stored = [...stored, ...missing.map((item, index) => ({ ...item, id: -(index + 1), createdAt: new Date() }))];
    } else if (live.length) {
      stored = live.map((item, index) => ({ ...item, id: -(index + 1), createdAt: new Date() }));
    }
  } catch (error) {
    if (!stored.length) throw error;
  }

  const deduped = Array.from(new Map(stored.map(item => [isoDate(item.observedAt), item])).values())
    .sort((a, b) => a.observedAt.getTime() - b.observedAt.getTime());
  if (!deduped.length) throw new Error("No exchange-rate observations are available yet.");
  return deduped;
}

export async function loadStoredHistory(pairValue: string, days = 180) {
  const pair = getPair(pairValue);
  const db = await getDb();
  if (!db) return [];
  const start = new Date(Date.now() - Math.min(Math.max(Math.round(days), 30), 730) * 86_400_000);
  return db.select().from(exchangeRateObservations)
    .where(and(eq(exchangeRateObservations.pair, pair.value), gte(exchangeRateObservations.observedAt, start)))
    .orderBy(desc(exchangeRateObservations.observedAt));
}
