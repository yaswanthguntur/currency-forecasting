import { useEffect, useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Link } from "wouter";
import { getMillisecondsUntilNextUtcDay, getUtcDayKey, hasUtcDayChanged } from "@/lib/dailyFreshness";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { RefreshCw, TrendingDown, TrendingUp, Minus, Database, Info, Activity, Clock3, ChevronDown, ShieldCheck, Newspaper, Coins, BarChart3 } from "lucide-react";
import { Area, AreaChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const horizons = [7, 14, 30];
const number = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const compactDate = new Intl.DateTimeFormat("en-IN", { month: "short", day: "numeric" });

function formatDate(value: string | Date) {
  return compactDate.format(new Date(value));
}

function MetricCard({ label, value, detail, accent = "text-foreground", icon: Icon }: { label: string; value: string; detail: string; accent?: string; icon: typeof Activity }) {
  return <Card className="border-0 shadow-sm bg-white/90 dark:bg-slate-950/80">
    <CardContent className="p-5">
      <div className="flex items-start justify-between gap-3"><div className="text-[11px] uppercase tracking-[0.18em] text-muted-foreground">{label}</div><Icon className={`h-4 w-4 ${accent}`} /></div>
      <div className={`mt-3 text-2xl font-semibold tracking-tight ${accent}`}>{value}</div>
      <div className="mt-1 text-xs text-muted-foreground">{detail}</div>
    </CardContent>
  </Card>;
}

function NewsSentimentPanel({ pair, forecastDirection }: { pair: string; forecastDirection?: "up" | "down" | "flat" }) {
  const news = trpc.market.newsSentiment.useQuery({ pair }, { retry: 1, staleTime: 15 * 60 * 1000 });
  const data = news.data;
  const bias = data?.bias === "base"
    ? `${data.base} strength vs. ${data.quote}`
    : data?.bias === "quote"
      ? `${data.quote} strength vs. ${data.base}`
      : "No clear pair-specific bias";
  const supportsTrend = forecastDirection === "up" ? data?.bias === "base" : data?.bias === "quote";
  const alignment = !forecastDirection || forecastDirection === "flat" || data?.bias === "neutral"
    ? "No directional confirmation"
    : supportsTrend ? "Headlines support the price trend" : "Headlines conflict with the price trend";

  return <Card className="mt-6 border-0 shadow-sm">
    <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
      <div>
        <CardTitle className="flex items-center gap-2 text-base"><Newspaper className="h-4 w-4 text-emerald-600" />News & FX sentiment</CardTitle>
        <p className="mt-1 text-xs text-muted-foreground">Recent Google News headlines · transparent currency-relative keyword scoring</p>
      </div>
      {data ? <Badge variant="outline" className="shrink-0">{data.stale ? "Cached feed" : "Past 7 days"}</Badge> : null}
    </CardHeader>
    <CardContent>
      {news.isLoading ? <div className="text-sm text-muted-foreground">Loading recent headlines…</div>
        : news.isError ? <p className="text-sm text-muted-foreground">News is temporarily unavailable. The price-based forecast is still available.</p>
          : data ? <div className="grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
            <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-900">
              <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">Net headline signal</div>
              <div className={`mt-2 text-xl font-semibold ${data.bias === "neutral" ? "text-slate-700 dark:text-slate-200" : data.bias === "base" ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"}`}>
                {data.score > 0 ? "+" : ""}{data.score.toFixed(2)}
              </div>
              <div className="mt-1 text-sm font-medium">{bias}</div>
              <div className="mt-2 text-xs text-muted-foreground">{data.articles.length} headlines · {Math.round(data.confidence * 100)}% directional coverage</div>
              <div className="mt-2 text-xs font-medium text-slate-700 dark:text-slate-200">{alignment}</div>
              <p className="mt-3 text-xs leading-5 text-muted-foreground">Experimental rules-based signal. It is shown separately and does not alter the numeric forecast until validated by historical backtesting.</p>
              {data.stale ? <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">Showing a previously fetched feed from {new Date(data.analyzedAt).toLocaleString()}.</p> : null}
            </div>
            <div className="space-y-3">
              {data.articles.length ? data.articles.slice(0, 6).map((article, index) => <a key={`${article.url}-${index}`} href={article.url} target="_blank" rel="noreferrer" className="block rounded-xl border border-slate-100 p-3 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] text-muted-foreground">{article.source} · {new Date(article.publishedAt).toLocaleDateString()}</span>
                  <Badge variant="outline" className="text-[10px]">{article.score > 0 ? `Supports ${data.base}` : article.score < 0 ? `Supports ${data.quote}` : "Neutral / unclear"}</Badge>
                </div>
                <div className="mt-1 text-sm font-medium leading-5">{article.title}</div>
              </a>) : <p className="text-sm text-muted-foreground">No recent headlines were found for this currency pair.</p>}
            </div>
          </div> : null}
    </CardContent>
  </Card>;
}

function GoldImpactPanel({ pair }: { pair: string }) {
  const query = trpc.market.goldImpact.useQuery({ pair }, { retry: 1, staleTime: 15 * 60 * 1000 });
  const data = query.data;
  const backtest = data?.backtest;
  const correlation = data?.laggedCorrelation;
  const correlationStrength = correlation === null || correlation === undefined
    ? "Not enough matched observations"
    : Math.abs(correlation) < 0.1 ? "Little linear relationship"
      : Math.abs(correlation) < 0.3 ? "Weak relationship"
        : Math.abs(correlation) < 0.5 ? "Moderate relationship" : "Strong relationship";
  const improvement = backtest?.rmseImprovementPct ?? 0;

  return <Card className="mt-6 border-0 shadow-sm">
    <CardHeader>
      <CardTitle className="flex items-center gap-2 text-base"><Coins className="h-4 w-4 text-amber-600" />Gold market factor</CardTitle>
      <p className="mt-1 text-xs text-muted-foreground">COMEX continuous gold futures · USD per troy ounce · lagged returns compared with {pair}</p>
    </CardHeader>
    <CardContent>
      {query.isLoading ? <div className="text-sm text-muted-foreground">Loading gold history and walk-forward comparison…</div>
        : query.isError ? <p className="text-sm text-muted-foreground">Gold data is temporarily unavailable. The FX forecast is still available.</p>
          : data ? <div className="space-y-5">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-900">
                <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">Latest gold close</div>
                <div className="mt-2 text-xl font-semibold">{usd.format(data.goldPriceUsdPerOunce)}</div>
                <div className="mt-1 text-xs text-muted-foreground">per troy ounce · {formatDate(data.goldAsOf)}</div>
              </div>
              <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-900">
                <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">Latest session move</div>
                <div className={`mt-2 text-xl font-semibold ${(data.change1dPct ?? 0) >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"}`}>{data.change1dPct === null ? "—" : `${data.change1dPct >= 0 ? "+" : ""}${data.change1dPct.toFixed(2)}%`}</div>
                <div className="mt-1 text-xs text-muted-foreground">Gold futures price change</div>
              </div>
              <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-900">
                <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">30-day gold move</div>
                <div className={`mt-2 text-xl font-semibold ${(data.change30dPct ?? 0) >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"}`}>{data.change30dPct === null ? "—" : `${data.change30dPct >= 0 ? "+" : ""}${data.change30dPct.toFixed(2)}%`}</div>
                <div className="mt-1 text-xs text-muted-foreground">Calendar-day change</div>
              </div>
              <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-900">
                <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">Lagged gold / FX correlation</div>
                <div className="mt-2 text-xl font-semibold">{correlation === null || correlation === undefined ? "—" : `${correlation > 0 ? "+" : ""}${correlation.toFixed(2)}`}</div>
                <div className="mt-1 text-xs text-muted-foreground">{correlationStrength} · {data.correlationDays} observations</div>
              </div>
            </div>
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
              <div className="h-36 rounded-xl border border-slate-100 p-3 dark:border-slate-800">
                <div className="mb-1 text-xs font-medium text-muted-foreground">Gold futures · last 90 sessions</div>
                <ResponsiveContainer width="100%" height="85%">
                  <AreaChart data={data.history}>
                    <defs><linearGradient id="goldFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#d97706" stopOpacity={0.22} /><stop offset="100%" stopColor="#d97706" stopOpacity={0.02} /></linearGradient></defs>
                    <XAxis dataKey="date" hide />
                    <YAxis domain={["auto", "auto"]} hide />
                    <Tooltip labelFormatter={value => formatDate(String(value))} formatter={(value: number) => [usd.format(value), "Gold close"]} />
                    <Area type="monotone" dataKey="close" stroke="#d97706" fill="url(#goldFill)" strokeWidth={2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              <div className="rounded-xl border border-slate-100 p-4 dark:border-slate-800">
                <div className="text-sm font-semibold">Walk-forward accuracy comparison · next FX session</div>
                {backtest ? <>
                  <div className="mt-3 grid grid-cols-[1fr_auto_auto] gap-x-4 gap-y-2 text-xs">
                    <span className="text-muted-foreground">Model</span><span className="text-right text-muted-foreground">RMSE (bps)</span><span className="text-right text-muted-foreground">Direction hit rate</span>
                    <span>Price-only baseline</span><span className="text-right">{backtest.baseline.rmseBps.toFixed(2)}</span><span className="text-right">{backtest.baseline.directionAccuracyPct.toFixed(1)}%</span>
                    <span>Baseline + lagged gold</span><span className="text-right">{backtest.withGold.rmseBps.toFixed(2)}</span><span className="text-right">{backtest.withGold.directionAccuracyPct.toFixed(1)}%</span>
                  </div>
                  <p className="mt-3 text-xs leading-5 text-muted-foreground">
                    {improvement > 0 ? `Gold reduced out-of-sample RMSE by ${improvement.toFixed(1)}%.` : improvement < 0 ? `Gold increased out-of-sample RMSE by ${Math.abs(improvement).toFixed(1)}%.` : "Gold did not change out-of-sample RMSE."}
                    {" "}Tested on {backtest.sampleDays} sequential days ({formatDate(backtest.startDate)}–{formatDate(backtest.endDate)}); gold returns are lagged one session to avoid same-day look-ahead.
                  </p>
                </> : <p className="mt-2 text-xs leading-5 text-muted-foreground">Only {data.alignedDays} matching FX/gold sessions are available. At least 182 matched sessions are required before reporting a one-day backtest.</p>}
              </div>
            </div>
            <p className="text-xs leading-5 text-muted-foreground">Correlation is not proof that gold caused the FX move. The gold-enhanced model is a research comparison only; the main forecast remains unchanged unless testing supports a reliable improvement. Source: {data.source}.</p>
          </div> : null}
    </CardContent>
  </Card>;
}

function IntradayPanel({ pair }: { pair: string }) {
  const query = trpc.market.intraday.useQuery({ pair }, { retry: 1, staleTime: 60 * 1000 });
  const data = query.data;
  return <Card className="mt-6 border-0 shadow-sm">
    <CardHeader>
      <CardTitle className="flex items-center gap-2 text-base"><Activity className="h-4 w-4 text-sky-600" />Intraday FX monitor</CardTitle>
      <p className="mt-1 text-xs text-muted-foreground">15-minute indicative quotes · provider timing may be delayed · not an execution price</p>
    </CardHeader>
    <CardContent>
      {query.isLoading ? <div className="text-sm text-muted-foreground">Loading recent intraday prices…</div>
        : query.isError ? <p className="text-sm text-muted-foreground">Intraday quotes are unavailable. The daily reference-rate chart remains available.</p>
          : data ? <div>
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div><span className="text-2xl font-semibold">{number.format(data.latestRate)}</span><span className="ml-2 text-sm text-muted-foreground">{data.pair}</span></div>
              <span className="text-xs text-muted-foreground">Latest quote: {new Date(data.latestTimestamp).toLocaleString()} · {data.source}</span>
            </div>
            <div className="mt-4 h-48">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.candles}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#dbe2e8" />
                  <XAxis dataKey="timestamp" tickFormatter={value => new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} minTickGap={45} tickLine={false} axisLine={false} fontSize={10} />
                  <YAxis domain={["auto", "auto"]} width={66} tickLine={false} axisLine={false} fontSize={10} tickFormatter={value => number.format(value)} />
                  <Tooltip labelFormatter={value => new Date(String(value)).toLocaleString()} formatter={(value: number) => [number.format(value), "Indicative rate"]} />
                  <Line type="monotone" dataKey="close" stroke="#0284c7" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Recent 15-minute bars, cached for one minute. These quotes are not used in the daily forecast or its accuracy metrics.</p>
          </div> : null}
    </CardContent>
  </Card>;
}

function MarketDriversPanel({ pair }: { pair: string }) {
  const query = trpc.market.drivers.useQuery({ pair }, { retry: 1, staleTime: 15 * 60 * 1000 });
  const data = query.data;
  return <Card className="mt-6 border-0 shadow-sm">
    <CardHeader>
      <CardTitle className="flex items-center gap-2 text-base"><Activity className="h-4 w-4 text-indigo-600" />Cross-market drivers</CardTitle>
      <p className="mt-1 text-xs text-muted-foreground">Gold, crude oil, and broad US-dollar moves versus the next FX session · association is not causation</p>
    </CardHeader>
    <CardContent>
      {query.isLoading ? <div className="text-sm text-muted-foreground">Loading market-driver history…</div>
        : query.isError ? <p className="text-sm text-muted-foreground">Cross-market driver data is temporarily unavailable.</p>
          : data ? <>
            <div className="grid gap-3 md:grid-cols-3">
              {data.drivers.map(driver => <div key={driver.key} className="rounded-xl bg-slate-50 p-4 dark:bg-slate-900">
                <div className="text-[11px] uppercase tracking-[0.16em] text-muted-foreground">{driver.label}</div>
                <div className="mt-2 text-xl font-semibold">{driver.currency === "USD" ? usd.format(driver.latest) : number.format(driver.latest)}</div>
                <div className="mt-1 text-xs text-muted-foreground">{driver.unit} · {formatDate(driver.asOf)}</div>
                <div className={`mt-3 text-sm font-medium ${(driver.change1dPct ?? 0) >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"}`}>1D {driver.change1dPct === null ? "—" : `${driver.change1dPct >= 0 ? "+" : ""}${driver.change1dPct.toFixed(2)}%`}</div>
                <div className="mt-1 text-xs text-muted-foreground">Lagged correlation {driver.laggedCorrelation === null ? "—" : driver.laggedCorrelation.toFixed(2)} · {driver.observations} sessions</div>
              </div>)}
            </div>
            <p className="mt-3 text-xs leading-5 text-muted-foreground">The correlation uses each driver’s daily return to compare with the following available FX reference-rate return. It is descriptive, not evidence that the driver caused the currency move. Source: {data.source}.</p>
          </> : null}
    </CardContent>
  </Card>;
}

function MacroEventsPanel({ pair }: { pair: string }) {
  const query = trpc.market.macroEvents.useQuery({ pair }, { retry: 1, staleTime: 15 * 60 * 1000 });
  const data = query.data;
  return <Card className="mt-6 border-0 shadow-sm">
    <CardHeader>
      <CardTitle className="flex items-center gap-2 text-base"><Clock3 className="h-4 w-4 text-violet-600" />Macro event monitor</CardTitle>
      <p className="mt-1 text-xs text-muted-foreground">Currency-related reported headlines tagged by topic · not a scheduled release calendar</p>
    </CardHeader>
    <CardContent>
      {query.isLoading ? <div className="text-sm text-muted-foreground">Loading recent macro headlines…</div>
        : query.isError ? <p className="text-sm text-muted-foreground">Macro headlines are temporarily unavailable.</p>
          : data ? <>
            <div className="grid gap-3 md:grid-cols-2">
              {data.headlines.slice(0, 6).map((headline, index) => <a key={`${headline.url}-${index}`} href={headline.url} target="_blank" rel="noreferrer" className="rounded-xl border border-slate-100 p-3 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="outline" className="text-[10px]">{headline.category}</Badge>
                  <span className="text-[11px] text-muted-foreground">{headline.source} · {new Date(headline.publishedAt).toLocaleDateString()}</span>
                </div>
                <div className="mt-2 text-sm font-medium leading-5">{headline.title}</div>
              </a>)}
            </div>
            {!data.headlines.length ? <p className="text-sm text-muted-foreground">No recent macro-related headlines were found for this pair.</p> : null}
            <p className="mt-3 text-xs text-muted-foreground">{data.source} · updated {new Date(data.fetchedAt).toLocaleTimeString()}</p>
          </> : null}
    </CardContent>
  </Card>;
}

export default function Home() {
  const [pair, setPair] = useState("USDINR");
  const [horizon, setHorizon] = useState(30);
  const [model, setModel] = useState<"trend" | "lstm" | "gru" | "hybrid">("trend");
  const historyInput = useMemo(() => ({ pair, days: 180 }), [pair]);
  const forecastInput = useMemo(() => ({ pair, horizon, model, refresh: false }), [pair, horizon, model]);
  const { data: pairs } = trpc.market.pairs.useQuery();
  const history = trpc.market.history.useQuery(historyInput, { retry: 1 });
  const forecast = trpc.forecast.get.useQuery(forecastInput, { retry: 1, refetchOnWindowFocus: true, staleTime: 6 * 60 * 60 * 1000 });
  const utils = trpc.useUtils();
  const refreshForecast = trpc.forecast.refresh.useMutation();
  const [refreshing, setRefreshing] = useState(false);

  const selectedPair = pairs?.find((item: { value: string; label: string; base: string; quote: string }) => item.value === pair);
  const chartData = useMemo(() => {
    const actual = (history.data?.observations ?? []).slice(-120).map(item => ({ date: item.date, actual: item.value }));
    const prediction = (forecast.data?.predictions ?? []).map((item: { date: string; value: number; low: number; high: number }) => ({ date: item.date, forecast: item.value, low: item.low, high: item.high }));
    const bridge = actual.length && prediction.length ? [{ date: actual[actual.length - 1].date, actual: actual[actual.length - 1].actual, forecast: actual[actual.length - 1].actual, low: actual[actual.length - 1].actual, high: actual[actual.length - 1].actual }] : [];
    return [...actual.slice(0, -1), ...bridge, ...prediction];
  }, [history.data, forecast.data]);

  async function refreshAll() {
    setRefreshing(true);
    try {
      await Promise.all([
        history.refetch(),
        refreshForecast.mutateAsync({ pair, horizon, model }),
        utils.market.newsSentiment.invalidate({ pair }),
      ]);
      await utils.forecast.get.invalidate();
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    const storageKey = "rate-atlas-last-seen-utc-day";
    const refreshIfNewDay = () => {
      if (document.visibilityState === "hidden") return;
      const today = getUtcDayKey();
      const lastSeen = localStorage.getItem(storageKey);
      if (lastSeen && hasUtcDayChanged(lastSeen)) void refreshAll();
      localStorage.setItem(storageKey, today);
    };
    let boundaryTimer: number | undefined;
    const scheduleNextUtcBoundary = () => {
      boundaryTimer = window.setTimeout(() => {
        if (document.visibilityState !== "hidden") {
          void refreshAll();
          localStorage.setItem(storageKey, getUtcDayKey());
        }
        scheduleNextUtcBoundary();
      }, getMillisecondsUntilNextUtcDay() + 1_000);
    };
    refreshIfNewDay();
    scheduleNextUtcBoundary();
    document.addEventListener("visibilitychange", refreshIfNewDay);
    window.addEventListener("focus", refreshIfNewDay);
    return () => {
      if (boundaryTimer !== undefined) window.clearTimeout(boundaryTimer);
      document.removeEventListener("visibilitychange", refreshIfNewDay);
      window.removeEventListener("focus", refreshIfNewDay);
    };
  }, [pair, horizon, model]);

  const isBusy = history.isLoading || forecast.isLoading;
  const direction = forecast.data?.direction;
  const directionLabel = direction === "up" ? "Upward bias" : direction === "down" ? "Downward bias" : "Range-bound";
  const directionIcon = direction === "up" ? TrendingUp : direction === "down" ? TrendingDown : Minus;
  const DirectionIcon = directionIcon;
  const delta = forecast.data ? ((forecast.data.predictedEndRate - forecast.data.currentRate) / forecast.data.currentRate) * 100 : 0;
  const rateLabel = selectedPair ? `${selectedPair.quote} per ${selectedPair.base}` : "Reference rate";

  return <div className="min-h-screen bg-[#f4f6f8] text-slate-900 dark:bg-[#08111f] dark:text-slate-100">
    <div className="mx-auto grid min-h-screen max-w-[1480px] lg:grid-cols-[244px_1fr]">
      <aside className="hidden border-r border-slate-200/80 bg-[#fbfcfd] px-5 py-7 dark:border-slate-800 dark:bg-[#0b1524] lg:flex lg:flex-col">
        <div className="flex items-center gap-3"><div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-emerald-400 dark:text-slate-950"><Activity className="h-4 w-4" /></div><div><div className="text-sm font-semibold tracking-tight">Rate Atlas</div><div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">FX intelligence</div></div></div>
        <nav className="mt-12 space-y-1 text-sm"><div className="flex items-center gap-3 rounded-xl bg-slate-900 px-3 py-2.5 font-medium text-white shadow-sm dark:bg-emerald-400 dark:text-slate-950"><Activity className="h-4 w-4" />Forecast overview</div><Link href="/research" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-muted-foreground transition-colors hover:bg-slate-100 hover:text-foreground dark:hover:bg-slate-900"><Activity className="h-4 w-4" />Technical & macro lab</Link><Link href="/dataset" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-muted-foreground transition-colors hover:bg-slate-100 hover:text-foreground dark:hover:bg-slate-900"><Database className="h-4 w-4" />Project dataset</Link><div className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-muted-foreground"><Database className="h-4 w-4" />Stored forecast runs</div><div className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-muted-foreground"><Info className="h-4 w-4" />Method & assumptions</div></nav>
        <div className="mt-auto rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950"><div className="flex items-center gap-2 text-xs font-semibold"><ShieldCheck className="h-4 w-4 text-emerald-600" />Transparent by design</div><p className="mt-2 text-xs leading-5 text-muted-foreground">Every run stores its inputs, timestamp, method, and confidence interval.</p></div>
      </aside>

      <main className="min-w-0 px-4 py-5 sm:px-6 lg:px-10 lg:py-8">
        <header className="flex flex-col gap-5 border-b border-slate-200/80 pb-6 dark:border-slate-800 sm:flex-row sm:items-end sm:justify-between"><div><div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.22em] text-emerald-700 dark:text-emerald-400"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />Market lens / daily</div><h1 className="text-3xl font-semibold tracking-[-0.04em] sm:text-4xl">Currency forecast desk</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Explore a clear, reproducible view of exchange-rate direction—anchored in observed history rather than opaque predictions.</p></div><div className="flex flex-wrap items-center gap-2"><Link href="/research" className="inline-flex h-10 w-fit items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:hover:bg-slate-900"><BarChart3 className="h-4 w-4 text-emerald-600" />Technical & macro lab</Link><Link href="/dataset" className="inline-flex h-10 w-fit items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:hover:bg-slate-900"><Database className="h-4 w-4 text-sky-600" />Project dataset</Link><Button variant="outline" className="w-fit gap-2 rounded-xl bg-white dark:bg-slate-950" onClick={refreshAll} disabled={refreshing || isBusy}><RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />Refresh data</Button></div></header>

        <section className="mt-6 flex flex-col gap-3 rounded-2xl border border-slate-200/80 bg-white/80 p-3 shadow-sm dark:border-slate-800 dark:bg-slate-950/60 sm:flex-row sm:items-center sm:justify-between"><div className="flex flex-wrap items-center gap-2"><div className="relative"><select aria-label="Currency pair" value={pair} onChange={event => setPair(event.target.value)} className="h-10 appearance-none rounded-xl border-0 bg-slate-100 py-2 pl-3 pr-9 text-sm font-semibold outline-none ring-emerald-500 focus:ring-2 dark:bg-slate-900">{pairs?.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select><ChevronDown className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-muted-foreground" /></div><select aria-label="Forecast model" value={model} onChange={event => setModel(event.target.value as typeof model)} className="h-10 rounded-xl border-0 bg-slate-100 px-3 text-sm font-semibold outline-none ring-emerald-500 focus:ring-2 dark:bg-slate-900"><option value="trend">Trend baseline</option><option value="lstm">LSTM + indicators</option><option value="gru">GRU + indicators</option><option value="hybrid">Hybrid ensemble</option></select><div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-900">{horizons.map(item => <button key={item} onClick={() => setHorizon(item)} className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${horizon === item ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white" : "text-muted-foreground"}`}>{item}D</button>)}</div></div><div className="flex items-center gap-2 text-xs text-muted-foreground"><Clock3 className="h-3.5 w-3.5" />Latest observation: {history.data?.latestTimestamp ? formatDate(history.data.latestTimestamp) : "—"}</div></section>

        {history.isError || forecast.isError ? <Card className="mt-6 border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/30"><CardContent className="flex items-start gap-3 p-5"><Info className="mt-0.5 h-5 w-5 text-rose-600" /><div><div className="font-medium">Forecast unavailable</div><p className="mt-1 text-sm text-muted-foreground">{forecast.error?.message ?? history.error?.message ?? "The required market data could not be loaded. Try refreshing in a moment."}</p></div></CardContent></Card> : null}

        <section className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-5">{isBusy ? Array.from({ length: 4 }).map((_, index) => <Card key={index}><CardContent className="p-5"><Skeleton className="h-3 w-24" /><Skeleton className="mt-4 h-8 w-32" /><Skeleton className="mt-2 h-3 w-24" /></CardContent></Card>) : <><MetricCard label="Current spot" value={forecast.data ? number.format(forecast.data.currentRate) : "—"} detail={rateLabel} icon={Activity} /><MetricCard label={`${horizon}-day endpoint`} value={forecast.data ? number.format(forecast.data.predictedEndRate) : "—"} detail={`${delta >= 0 ? "+" : ""}${delta.toFixed(2)}% vs. spot`} accent={delta >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"} icon={DirectionIcon} /><MetricCard label="Projected direction" value={forecast.data ? directionLabel : "—"} detail="Trend signal, not a recommendation" accent={direction === "down" ? "text-rose-700 dark:text-rose-400" : "text-emerald-700 dark:text-emerald-400"} icon={DirectionIcon} /><MetricCard label="Model MAPE" value={forecast.data ? `${forecast.data.mape.toFixed(2)}%` : "—"} detail={`RMSE ${forecast.data ? number.format(forecast.data.rmse) : "—"}`} icon={ShieldCheck} /><MetricCard label="95% confidence" value={forecast.data ? `${number.format(forecast.data.confidenceLow)} – ${number.format(forecast.data.confidenceHigh)}` : "—"} detail={`First forecast day · ${horizon}D horizon`} icon={ShieldCheck} /></>}</section>

        <NewsSentimentPanel pair={pair} forecastDirection={forecast.data?.direction} />
        <IntradayPanel pair={pair} />
        <MacroEventsPanel pair={pair} />
        <MarketDriversPanel pair={pair} />
        <GoldImpactPanel pair={pair} />

        <section className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]"><Card className="min-w-0 border-0 shadow-sm"><CardHeader className="flex flex-row items-start justify-between space-y-0 pb-0"><div><CardTitle className="text-base">Observed history & forecast path</CardTitle><p className="mt-1 text-xs text-muted-foreground">Actual reference rates with a {horizon}-business-day projection and 95% uncertainty band.</p></div><Badge variant="outline" className="gap-1.5 rounded-full font-normal"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />{forecast.data?.cached ? "Stored run" : "Fresh run"}</Badge></CardHeader><CardContent className="pt-6"><div className="h-[340px] w-full">{chartData.length ? <ResponsiveContainer width="100%" height="100%"><LineChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}><defs><linearGradient id="confidenceFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#10b981" stopOpacity={0.18} /><stop offset="100%" stopColor="#10b981" stopOpacity={0.02} /></linearGradient></defs><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#dbe2e8" /><XAxis dataKey="date" tickFormatter={formatDate} tickLine={false} axisLine={false} minTickGap={35} fontSize={11} /><YAxis domain={["auto", "auto"]} tickLine={false} axisLine={false} width={58} fontSize={11} tickFormatter={value => Number(value).toFixed(1)} /><Tooltip labelFormatter={value => formatDate(String(value))} formatter={(value: number, name: string) => [number.format(value), name === "actual" ? "Observed" : name === "forecast" ? "Forecast" : name === "low" ? "Lower band" : "Upper band"]} contentStyle={{ borderRadius: 12, border: "1px solid #e2e8f0", boxShadow: "0 8px 24px rgba(15,23,42,.08)" }} /><Area type="monotone" dataKey="high" stroke="none" fill="url(#confidenceFill)" connectNulls /><Area type="monotone" dataKey="low" stroke="none" fill="#fff" fillOpacity={1} connectNulls /><Line type="monotone" dataKey="actual" stroke="#334155" strokeWidth={2.2} dot={false} connectNulls /><Line type="monotone" dataKey="forecast" stroke="#059669" strokeWidth={2.5} strokeDasharray="6 5" dot={false} connectNulls /></LineChart></ResponsiveContainer> : <div className="flex h-full items-center justify-center text-sm text-muted-foreground">No chart observations available.</div>}</div><div className="mt-4 flex flex-wrap gap-4 text-xs text-muted-foreground"><span className="flex items-center gap-2"><span className="h-0.5 w-5 bg-slate-600" />Observed</span><span className="flex items-center gap-2"><span className="h-0.5 w-5 border-t-2 border-dashed border-emerald-600" />Forecast</span><span className="flex items-center gap-2"><span className="h-3 w-5 rounded-sm bg-emerald-100" />95% band</span></div></CardContent></Card>

          <div className="space-y-6"><Card className="border-0 shadow-sm"><CardHeader><CardTitle className="flex items-center gap-2 text-base"><Info className="h-4 w-4 text-emerald-600" />Methodology</CardTitle></CardHeader><CardContent className="space-y-4 text-sm"><div><div className="font-medium">{forecast.data?.method ?? "Trend model"}</div><p className="mt-1 leading-5 text-muted-foreground">The trend option is the linear baseline; LSTM and GRU options train on price history and technical indicators with a chronological holdout.</p></div><div className="grid grid-cols-2 gap-3"><div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900"><div className="text-[10px] uppercase tracking-wider text-muted-foreground">Lookback</div><div className="mt-1 font-semibold">{forecast.data?.lookbackDays ?? "—"} observations</div></div><div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-900"><div className="text-[10px] uppercase tracking-wider text-muted-foreground">Horizon</div><div className="mt-1 font-semibold">{horizon} days</div></div></div><p className="leading-5 text-muted-foreground">{forecast.data?.assumptions ?? "Forecast assumptions appear after the first successful run."}</p><p className="leading-5 text-muted-foreground">Headlines are shown as a separate experimental signal; they do not change the rate projection until validated with historical backtesting.</p></CardContent></Card><Card className="border-amber-200 bg-amber-50/70 shadow-sm dark:border-amber-900 dark:bg-amber-950/20"><CardContent className="p-5"><div className="text-xs font-semibold uppercase tracking-[0.16em] text-amber-800 dark:text-amber-300">Important context</div><p className="mt-2 text-sm leading-6 text-amber-950/80 dark:text-amber-100/80">Projections are informational only, not financial advice. Exchange rates can change abruptly due to policy, macroeconomic, liquidity, and geopolitical events.</p></CardContent></Card></div></section>

        <footer className="mt-8 flex flex-col gap-2 border-t border-slate-200/80 pt-5 text-xs text-muted-foreground dark:border-slate-800 sm:flex-row sm:items-center sm:justify-between"><span>Rates: Frankfurter / ECB · Headlines: Google News RSS · sentiment is experimental</span><span>Generated: {forecast.data?.generatedAt ? new Date(forecast.data.generatedAt).toLocaleString() : "—"}</span></footer>
      </main>
    </div>
  </div>;
}
