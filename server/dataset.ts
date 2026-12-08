import { asc } from "drizzle-orm";
import type { Express } from "express";
import { exchangeRateObservations } from "../drizzle/schema";
import { getDb } from "./db";
import { fetchReferenceHistory, SUPPORTED_PAIRS } from "./currency";
import { loadYahooDaily } from "./marketData";
import { buildTrainingDatasetRows, TRAINING_DATASET_COLUMNS, type ReferencePoint, type TrainingDatasetRow } from "./trainingDataset";

type StoredPoint = ReferencePoint & { pair: string };
function csvCell(value: unknown) {
  let text = value instanceof Date ? value.toISOString() : value == null ? "" : String(value);
  if (typeof value === "string" && /^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export function formatDatasetCsv(rows: TrainingDatasetRow[]) {
  const header = TRAINING_DATASET_COLUMNS.join(",");
  const data = rows.map(row => TRAINING_DATASET_COLUMNS.map(column => csvCell(row[column])).join(","));
  return `\uFEFF${[header, ...data].join("\r\n")}\r\n`;
}

async function loadStoredObservations(): Promise<StoredPoint[]> {
  const db = await getDb();
  if (!db) return [];
  try {
    return await db.select({
      pair: exchangeRateObservations.pair,
      observedAt: exchangeRateObservations.observedAt,
      closeRate: exchangeRateObservations.closeRate,
      source: exchangeRateObservations.source,
    }).from(exchangeRateObservations).orderBy(asc(exchangeRateObservations.observedAt));
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.warn(`[Dataset] Reading stored observations failed; using recent live history: ${reason}`);
    return [];
  }
}

async function loadDatasetRows(): Promise<{ rows: TrainingDatasetRow[]; source: string }> {
  const stored = await loadStoredObservations();
  const pairRows = await Promise.all(SUPPORTED_PAIRS.map(async pair => {
    const storedPair = stored.filter(point => point.pair === pair.value);
    const references = storedPair.length ? storedPair : await fetchReferenceHistory(pair.value, 730);
    const bars = await loadYahooDaily(`${pair.base}${pair.quote}=X`, "2y");
    return buildTrainingDatasetRows(pair.value, references, bars);
  }));
  const usesLiveFallback = SUPPORTED_PAIRS.some(pair => !stored.some(point => point.pair === pair.value));
  return {
    rows: pairRows.flat(),
    source: usesLiveFallback
      ? "Stored FX observations plus Frankfurter/ECB fallback; OHLC and technicals from Yahoo Finance"
      : "Stored FX observations; OHLC and technicals from Yahoo Finance",
  };
}

export function registerDatasetDownload(app: Express) {
  app.get("/api/dataset.csv", (_request, response, next) => {
    void loadDatasetRows()
      .then(({ rows, source }) => {
        response.set({
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="rate-atlas-training-dataset.csv"',
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
          "X-Dataset-Source": source,
        });
        response.send(formatDatasetCsv(rows));
      })
      .catch(next);
  });
}
