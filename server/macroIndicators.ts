import { loadYahooDaily } from "./marketData";

const CACHE_MS = 15 * 60 * 1000;
const FRED_SOURCE = "FRED · OECD";
let cached: { fetchedAt: number; indicators: MacroIndicator[] } | undefined;

export type MacroIndicator = {
  key: string;
  label: string;
  description: string;
  value: number | null;
  unit: string;
  asOf: string | null;
  source: string;
  error?: string;
};

type Observation = { date: string; value: number };
type MacroDefinition = Omit<MacroIndicator, "value" | "asOf" | "error"> & {
  kind: "yahoo" | "fred" | "usCpi";
  series: string;
};

const definitions: MacroDefinition[] = [
  { key: "nifty", label: "Nifty 50", description: "India equity benchmark", unit: "index points", source: "Yahoo Finance · ^NSEI", kind: "yahoo", series: "^NSEI" },
  { key: "indiaRate", label: "India interest rate", description: "Monthly interbank call-money rate", unit: "%", source: FRED_SOURCE, kind: "fred", series: "IRSTCI01INM156N" },
  { key: "indiaInflation", label: "India inflation", description: "Annual consumer price inflation", unit: "% annual", source: "FRED · World Bank", kind: "fred", series: "FPCPITOTLZGIND" },
  { key: "sp500", label: "S&P 500", description: "US equity benchmark", unit: "index points", source: "Yahoo Finance · ^GSPC", kind: "yahoo", series: "^GSPC" },
  { key: "usRate", label: "US interest rate", description: "Effective federal funds rate", unit: "%", source: "FRED · Federal Reserve", kind: "fred", series: "FEDFUNDS" },
  { key: "usInflation", label: "US inflation", description: "Consumer prices, year over year", unit: "% YoY", source: "FRED · U.S. Bureau of Labor Statistics", kind: "usCpi", series: "CPIAUCSL" },
  { key: "gold", label: "Gold rate", description: "COMEX continuous futures", unit: "USD / troy oz", source: "Yahoo Finance · GC=F", kind: "yahoo", series: "GC=F" },
  { key: "forexReserves", label: "India forex reserves", description: "Foreign exchange reserves excluding gold", unit: "USD millions", source: "FRED · IMF", kind: "fred", series: "TRESEGINM052N" },
  { key: "india10y", label: "India 10Y yield", description: "10-year government bond yield", unit: "%", source: FRED_SOURCE, kind: "fred", series: "INDIRLTLT01STM" },
];

export function parseFredCsv(csv: string): Observation[] {
  return csv.replace(/^\uFEFF/, "").trim().split(/\r?\n/).slice(1).flatMap(line => {
    const [date, rawValue] = line.split(",");
    const value = Number(rawValue);
    return date && rawValue?.trim() && Number.isFinite(value) ? [{ date, value }] : [];
  });
}

export function calculateYearOverYear(observations: Observation[]): Observation | null {
  const sorted = [...observations].sort((a, b) => a.date.localeCompare(b.date));
  for (let index = sorted.length - 1; index >= 0; index -= 1) {
    const current = sorted[index];
    if (current.value <= 0) continue;
    const currentMonth = current.date.slice(0, 7);
    const priorYearMonth = `${Number(currentMonth.slice(0, 4)) - 1}${currentMonth.slice(4)}`;
    const prior = sorted.find(point => point.date.slice(0, 7) === priorYearMonth);
    if (prior && prior.value > 0) return { date: current.date, value: (current.value / prior.value - 1) * 100 };
  }
  return null;
}

async function loadFredSeries(series: string): Promise<Observation[]> {
  const start = new Date(Date.now() - 3 * 366 * 86_400_000).toISOString().slice(0, 10);
  const url = `https://fred.stlouisfed.org/graph/fredgraph.csv?id=${encodeURIComponent(series)}&cosd=${start}`;
  const response = await fetch(url, {
    headers: { accept: "text/csv", "user-agent": "RateAtlas/1.0" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`FRED source unavailable (${response.status}).`);
  const observations = parseFredCsv(await response.text());
  if (!observations.length) throw new Error("FRED returned no recent observations.");
  return observations;
}

async function loadIndicator(definition: MacroDefinition): Promise<MacroIndicator> {
  const { kind, series, ...display } = definition;
  try {
    if (kind === "yahoo") {
      const bars = await loadYahooDaily(series, "1mo");
      const latest = bars[bars.length - 1];
      return { ...display, value: latest.close, asOf: latest.date };
    }

    const observations = await loadFredSeries(series);
    const latest = kind === "usCpi"
      ? calculateYearOverYear(observations)
      : observations[observations.length - 1];
    if (!latest) throw new Error("There is not enough history to calculate the latest value.");
    return { ...display, value: latest.value, asOf: latest.date };
  } catch {
    return {
      ...display,
      value: null,
      asOf: null,
      error: "This source is temporarily unavailable; no value is being substituted.",
    };
  }
}

export async function loadMacroIndicators(): Promise<MacroIndicator[]> {
  if (cached && Date.now() - cached.fetchedAt < CACHE_MS) return cached.indicators;
  const indicators = await Promise.all(definitions.map(loadIndicator));
  cached = { fetchedAt: Date.now(), indicators };
  return indicators;
}
