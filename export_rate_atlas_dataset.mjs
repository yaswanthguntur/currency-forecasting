import fs from "node:fs/promises";
import path from "node:path";
import mysql from "mysql2/promise";

const outputDir = "/home/ubuntu/rate-atlas-dataset";
await fs.rm(outputDir, { recursive: true, force: true });
await fs.mkdir(outputDir, { recursive: true });

const connection = await mysql.createConnection(process.env.DATABASE_URL);
const [observations] = await connection.query("SELECT id, pair, baseCurrency, quoteCurrency, observedAt, closeRate, source, createdAt FROM exchange_rate_observations ORDER BY pair, observedAt, id");
const [runs] = await connection.query("SELECT id, pair, horizonDays, method, lookbackDays, generatedAt, latestObservationAt, currentRate, predictedEndRate, direction, confidenceLow, confidenceHigh, rmse, mape, assumptions, predictionsJson FROM forecast_runs ORDER BY generatedAt, id");
await connection.end();

const iso = value => value instanceof Date ? value.toISOString() : value == null ? "" : String(value);
const csvEscape = value => {
  const text = value == null ? "" : value instanceof Date ? value.toISOString() : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};
const writeCsv = async (filename, rows, columns) => {
  const lines = [columns.join(",")];
  for (const row of rows) lines.push(columns.map(column => csvEscape(row[column])).join(","));
  await fs.writeFile(path.join(outputDir, filename), `${lines.join("\n")}\n`, "utf8");
};

const observationColumns = ["id", "pair", "baseCurrency", "quoteCurrency", "observedAt", "closeRate", "source", "createdAt"];
const runColumns = ["id", "pair", "horizonDays", "method", "lookbackDays", "generatedAt", "latestObservationAt", "currentRate", "predictedEndRate", "direction", "confidenceLow", "confidenceHigh", "rmse", "mape", "assumptions", "predictionsJson"];
await writeCsv("exchange_rate_observations.csv", observations, observationColumns);
await writeCsv("forecast_runs.csv", runs, runColumns);

const predictions = [];
for (const run of runs) {
  let items = [];
  try { items = JSON.parse(run.predictionsJson ?? "[]"); } catch { items = []; }
  for (const item of items) predictions.push({ forecastRunId: run.id, pair: run.pair, horizonDays: run.horizonDays, generatedAt: iso(run.generatedAt), date: item.date ?? "", value: item.value ?? "", low: item.low ?? "", high: item.high ?? "", kind: item.kind ?? "" });
}
await writeCsv("forecast_predictions.csv", predictions, ["forecastRunId", "pair", "horizonDays", "generatedAt", "date", "value", "low", "high", "kind"]);

const pairSummary = new Map();
for (const row of observations) {
  const existing = pairSummary.get(row.pair) ?? { pair: row.pair, count: 0, earliest: row.observedAt, latest: row.observedAt, source: row.source };
  existing.count += 1;
  if (new Date(row.observedAt) < new Date(existing.earliest)) existing.earliest = row.observedAt;
  if (new Date(row.observedAt) > new Date(existing.latest)) existing.latest = row.observedAt;
  pairSummary.set(row.pair, existing);
}
await writeCsv("pair_summary.csv", [...pairSummary.values()], ["pair", "count", "earliest", "latest", "source"]);

const generatedAt = new Date().toISOString();
const sourceUrl = "https://api.frankfurter.app/";
const metadata = `# Rate Atlas Dataset Export\n\nGenerated at: ${generatedAt}\n\n## What this package contains\n\nThis package contains the exact persisted records available in the project database at export time. It does not contain fabricated, randomly generated, or simulated observations.\n\n| File | Description |\n| --- | --- |\n| exchange_rate_observations.csv | Every persisted normalized exchange-rate observation used by the project |\n| forecast_runs.csv | Every persisted forecast-run record, including method, metrics, assumptions, and raw serialized predictions |\n| forecast_predictions.csv | The prediction arrays from forecast runs expanded into one row per forecast date |\n| pair_summary.csv | Counts and date ranges by currency pair |\n\n## Observation source\n\nThe backend retrieves daily reference rates from the Frankfurter API, which is based on European Central Bank reference rates: ${sourceUrl}\n\nSupported pairs in the project are USDINR, EURINR, GBPINR, JPYINR, and EURUSD. The backend requests a dynamic date range, normalizes dates to UTC, removes duplicate observation dates, and stores new observations in the exchange_rate_observations table. When the upstream source is unavailable, previously stored observations are used as a fallback.\n\n## Forecast method\n\nForecasts are generated using the project’s transparent 60-day ordinary-least-squares trend method with a 95% residual confidence band. Future timestamps use business days. Forecast run metadata and predictions are stored in forecast_runs so a reviewer can reproduce which pair, horizon, lookback, method, timestamp, and assumptions were used.\n\n## Important interpretation note\n\nThe observation table is a historical reference-rate dataset, not an intraday trading feed. Weekends and reference-rate holidays may have no new observation. The forecast output is informational only and is not financial advice.\n\n## Reproducibility\n\nTo connect a forecast to its inputs, use the pair and latestObservationAt fields in forecast_runs, then filter exchange_rate_observations for the same pair and the relevant lookback window. The raw predictionsJson column in forecast_runs is retained exactly as stored, while forecast_predictions.csv provides the same prediction array in tabular form.\n\n## Export counts\n\n- Observation rows: ${observations.length}\n- Forecast-run rows: ${runs.length}\n- Expanded prediction rows: ${predictions.length}\n- Currency pairs present in observations: ${[...pairSummary.keys()].sort().join(", ")}\n`;
await fs.writeFile(path.join(outputDir, "DATASET_README.md"), metadata, "utf8");
console.log(JSON.stringify({ outputDir, observationRows: observations.length, forecastRunRows: runs.length, predictionRows: predictions.length, pairs: [...pairSummary.keys()].sort() }, null, 2));
