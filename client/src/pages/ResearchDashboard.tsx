import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Activity, ArrowLeftRight, BarChart3, CalendarClock, ChevronDown, Clock3, Home, Landmark, RefreshCw, ShieldCheck, TrendingUp } from "lucide-react";
import { Area, AreaChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const number = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
const shortDate = new Intl.DateTimeFormat("en-IN", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

type ForecastPointView = { date: string; value: number; low: number; high: number };
type SupportedPairView = { value: string; label: string; base: string; quote: string };
type MacroIndicatorView = { key: string; label: string; description: string; value: number | null; unit: string; asOf: string | null; source: string; error?: string };

function dateLabel(value: string | Date) {
  return shortDate.format(value instanceof Date ? value : new Date(value));
}

function SignalCard({ label, value, note, signal }: { label: string; value: string; note: string; signal?: string }) {
  return <Card className="border-0 shadow-sm">
    <CardContent className="p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">{label}</div>
        {signal ? <Badge variant="outline" className="shrink-0 rounded-full text-[10px]">{signal}</Badge> : null}
      </div>
      <div className="mt-3 break-words text-lg font-semibold tracking-tight">{value}</div>
      <div className="mt-1 text-xs leading-5 text-muted-foreground">{note}</div>
    </CardContent>
  </Card>;
}

function macroValue(item: { key: string; value: number | null; unit: string }) {
  if (item.value === null) return "Unavailable";
  if (item.key === "gold") return usd.format(item.value);
  if (item.key === "forexReserves") return `USD ${compact.format(item.value / 1_000)}B`;
  if (item.unit.startsWith("%")) return `${item.value.toFixed(2)}%`;
  return number.format(item.value);
}

export default function ResearchDashboard() {
  const [pair, setPair] = useState("USDINR");
  const [targetDate, setTargetDate] = useState("");
  const pairs = trpc.market.pairs.useQuery();
  const forecast = trpc.forecast.get.useQuery({ pair, horizon: 30, refresh: false }, { retry: 1, staleTime: 6 * 60 * 60 * 1000 });
  const technicals = trpc.market.technicals.useQuery({ pair }, { retry: 1, staleTime: 15 * 60 * 1000 });
  const macro = trpc.market.macroIndicators.useQuery(undefined, { retry: 1, staleTime: 15 * 60 * 1000 });
  const predictions: ForecastPointView[] = forecast.data?.predictions ?? [];
  const pairOptions: SupportedPairView[] = pairs.data ?? [];
  const macroIndicators: MacroIndicatorView[] = macro.data ?? [];

  useEffect(() => {
    const availableDates = predictions.map(item => item.date.slice(0, 10));
    setTargetDate(current => availableDates.includes(current) ? current : availableDates[0] ?? "");
  }, [predictions]);

  const target = predictions.find(item => item.date.slice(0, 10) === targetDate);
  const changePct = forecast.data && target
    ? (target.value / forecast.data.currentRate - 1) * 100
    : null;
  const isBusy = forecast.isLoading || technicals.isLoading || macro.isLoading;
  const plotData = useMemo(() => predictions.map(point => ({
    date: point.date,
    value: point.value,
    low: point.low,
    high: point.high,
  })), [predictions]);
  const selectedPair = pairOptions.find(item => item.value === pair);

  const rsiSignal = technicals.data
    ? technicals.data.rsi14 >= 70 ? "Upper zone" : technicals.data.rsi14 <= 30 ? "Lower zone" : "Mid-range"
    : undefined;
  const stochasticSignal = technicals.data
    ? technicals.data.stochasticK >= 80 ? "Upper zone" : technicals.data.stochasticK <= 20 ? "Lower zone" : "Mid-range"
    : undefined;
  const adxSignal = technicals.data
    ? technicals.data.adx14 >= 25 ? "Trend present" : "Weak trend"
    : undefined;
  const trendSignal = technicals.data
    ? technicals.data.ema20 >= technicals.data.ema50 ? "EMA 20 above 50" : "EMA 20 below 50"
    : undefined;

  return <div className="min-h-screen bg-[#f4f6f8] text-slate-900 dark:bg-[#08111f] dark:text-slate-100">
    <div className="mx-auto grid min-h-screen max-w-[1480px] lg:grid-cols-[244px_1fr]">
      <aside className="hidden border-r border-slate-200/80 bg-[#fbfcfd] px-5 py-7 dark:border-slate-800 dark:bg-[#0b1524] lg:flex lg:flex-col">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-emerald-400 dark:text-slate-950"><Activity className="h-4 w-4" /></div>
          <div><div className="text-sm font-semibold tracking-tight">Rate Atlas</div><div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">FX intelligence</div></div>
        </div>
        <nav className="mt-12 space-y-1 text-sm">
          <Link href="/" className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-muted-foreground transition-colors hover:bg-slate-100 hover:text-foreground dark:hover:bg-slate-900"><Home className="h-4 w-4" />Forecast overview</Link>
          <div className="flex items-center gap-3 rounded-xl bg-slate-900 px-3 py-2.5 font-medium text-white shadow-sm dark:bg-emerald-400 dark:text-slate-950"><BarChart3 className="h-4 w-4" />Technical & macro lab</div>
        </nav>
        <div className="mt-auto rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-950">
          <div className="flex items-center gap-2 text-xs font-semibold"><ShieldCheck className="h-4 w-4 text-emerald-600" />Inputs stay transparent</div>
          <p className="mt-2 text-xs leading-5 text-muted-foreground">Every market reading shows its source and latest observation date.</p>
        </div>
      </aside>

      <main className="min-w-0 px-4 py-5 sm:px-6 lg:px-10 lg:py-8">
        <header className="flex flex-col gap-5 border-b border-slate-200/80 pb-6 dark:border-slate-800 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="mb-3 flex flex-wrap items-center gap-4"><Link href="/" className="inline-flex items-center gap-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"><ArrowLeftRight className="h-3.5 w-3.5" />Back to forecast overview</Link><Link href="/dataset" className="inline-flex items-center gap-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"><Landmark className="h-3.5 w-3.5" />Project dataset</Link></div>
            <div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.22em] text-emerald-700 dark:text-emerald-400"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />Research workspace</div>
            <h1 className="text-3xl font-semibold tracking-[-0.04em] sm:text-4xl">Technical & macro lab</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Inspect a dated FX forecast alongside technical signals and the macro series in your research brief.</p>
          </div>
          <Button variant="outline" className="w-fit gap-2 rounded-xl bg-white dark:bg-slate-950" onClick={() => { void Promise.all([forecast.refetch(), technicals.refetch(), macro.refetch()]); }} disabled={isBusy}>
            <RefreshCw className="h-4 w-4" />Refresh data
          </Button>
        </header>

        <section className="mt-6 flex flex-col gap-4 rounded-2xl border border-slate-200/80 bg-white/80 p-4 shadow-sm dark:border-slate-800 dark:bg-slate-950/60 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-wrap gap-3">
            <label className="grid gap-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
              Currency pair
              <span className="relative">
                <select aria-label="Currency pair" value={pair} onChange={event => setPair(event.target.value)} className="h-10 min-w-36 appearance-none rounded-xl border-0 bg-slate-100 py-2 pl-3 pr-9 text-sm font-semibold normal-case tracking-normal text-slate-900 outline-none ring-emerald-500 focus:ring-2 dark:bg-slate-900 dark:text-slate-100">
                  {pairOptions.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-3 h-4 w-4" />
              </span>
            </label>
            <label className="grid gap-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
              Exact forecast date
              <span className="relative">
                <select aria-label="Exact forecast date" value={targetDate} onChange={event => setTargetDate(event.target.value)} disabled={!predictions.length} className="h-10 min-w-48 appearance-none rounded-xl border-0 bg-slate-100 py-2 pl-3 pr-9 text-sm font-semibold normal-case tracking-normal text-slate-900 outline-none ring-emerald-500 focus:ring-2 disabled:opacity-50 dark:bg-slate-900 dark:text-slate-100">
                  {predictions.map(item => <option key={item.date} value={item.date.slice(0, 10)}>{dateLabel(item.date)}</option>)}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 top-3 h-4 w-4" />
              </span>
            </label>
          </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground"><Clock3 className="h-3.5 w-3.5" />Forecast starts after {forecast.data?.latestObservationAt ? dateLabel(forecast.data.latestObservationAt) : "latest available reference rate"}</div>
        </section>

        {forecast.isError ? <Card className="mt-5 border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/30"><CardContent className="p-4 text-sm text-rose-800 dark:text-rose-200">Forecast data is temporarily unavailable. Refresh to try again; technical and macro data remain separate.</CardContent></Card> : null}

        <section className="mt-5 grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,.65fr)]">
          <Card className="border-0 shadow-sm">
            <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
              <div><CardTitle className="text-base">Selected-date estimate</CardTitle><p className="mt-1 text-xs text-muted-foreground">{selectedPair?.label ?? pair} · {targetDate ? dateLabel(targetDate) : "Choose a forecast date"}</p></div>
              <Badge variant="outline" className="shrink-0 rounded-full font-normal">Baseline model</Badge>
            </CardHeader>
            <CardContent>
              {forecast.isLoading ? <Skeleton className="h-24 w-full" /> : target && forecast.data ? <div className="grid gap-4 sm:grid-cols-3">
                <div className="rounded-xl bg-slate-50 p-4 text-slate-900 dark:bg-slate-900 dark:text-slate-100"><div className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">Projected rate</div><div className="mt-2 text-2xl font-semibold">{number.format(target.value)}</div><div className="mt-1 text-xs text-muted-foreground">{selectedPair?.quote ?? "Quote"} per {selectedPair?.base ?? "base"}</div></div>
                <div className="rounded-xl bg-slate-50 p-4 text-slate-900 dark:bg-slate-900 dark:text-slate-100"><div className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">Change vs. spot</div><div className={`mt-2 text-2xl font-semibold ${(changePct ?? 0) >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"}`}>{(changePct ?? 0) >= 0 ? "+" : ""}{(changePct ?? 0).toFixed(2)}%</div><div className="mt-1 text-xs text-muted-foreground">Spot {number.format(forecast.data.currentRate)}</div></div>
                <div className="rounded-xl bg-slate-50 p-4 text-slate-900 dark:bg-slate-900 dark:text-slate-100"><div className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">95% model interval</div><div className="mt-2 text-lg font-semibold">{number.format(target.low)} – {number.format(target.high)}</div><div className="mt-1 text-xs text-muted-foreground">Uncertainty grows with forecast distance</div></div>
              </div> : <div className="text-sm text-muted-foreground">A dated estimate will appear after the forecast is available.</div>}
            </CardContent>
          </Card>
          <Card className="border-0 shadow-sm">
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><CalendarClock className="h-4 w-4 text-emerald-600" />Forecast context</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">Model</span><span className="text-right font-medium">{forecast.data?.method ?? "60-day trend baseline"}</span></div>
              <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">Forecast window</span><span className="font-medium">30 market sessions</span></div>
              <div className="flex items-center justify-between gap-3"><span className="text-muted-foreground">Observation date</span><span className="font-medium">{forecast.data?.latestObservationAt ? dateLabel(forecast.data.latestObservationAt) : "—"}</span></div>
              <p className="border-t border-slate-100 pt-3 text-xs leading-5 text-muted-foreground dark:border-slate-800">Indicators and macro series are displayed for analysis; they do not change the baseline prediction until an out-of-sample test demonstrates a reliable improvement.</p>
            </CardContent>
          </Card>
        </section>

        <section className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
          <Card className="min-w-0 border-0 shadow-sm">
            <CardHeader><CardTitle className="text-base">Projected path by market date</CardTitle><p className="mt-1 text-xs text-muted-foreground">Select any forecast session above to see its estimate and uncertainty range.</p></CardHeader>
            <CardContent><div className="h-[300px] w-full">
              {plotData.length ? <ResponsiveContainer width="100%" height="100%"><LineChart data={plotData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
                <defs><linearGradient id="researchBand" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#10b981" stopOpacity={0.18} /><stop offset="100%" stopColor="#10b981" stopOpacity={0.02} /></linearGradient></defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#dbe2e8" />
                <XAxis dataKey="date" tickFormatter={value => dateLabel(String(value))} tickLine={false} axisLine={false} minTickGap={35} fontSize={10} />
                <YAxis domain={["auto", "auto"]} tickLine={false} axisLine={false} width={62} fontSize={10} tickFormatter={value => number.format(Number(value))} />
                <Tooltip labelFormatter={value => dateLabel(String(value))} formatter={(value: number, name: string) => [number.format(value), name === "value" ? "Forecast" : name === "low" ? "Lower range" : "Upper range"]} />
                {target ? <ReferenceLine x={target.date} stroke="#0f766e" strokeDasharray="4 4" /> : null}
                <Area type="monotone" dataKey="high" stroke="none" fill="url(#researchBand)" />
                <Area type="monotone" dataKey="low" stroke="none" fill="#fff" fillOpacity={1} />
                <Line type="monotone" dataKey="value" stroke="#059669" strokeWidth={2.5} dot={false} />
              </LineChart></ResponsiveContainer> : <div className="flex h-full items-center justify-center text-sm text-muted-foreground">Forecast path is loading or unavailable.</div>}
            </div></CardContent>
          </Card>
          <Card className="border-0 shadow-sm">
            <CardHeader><CardTitle className="flex items-center gap-2 text-base"><ShieldCheck className="h-4 w-4 text-emerald-600" />Accuracy & limits</CardTitle></CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="rounded-xl bg-slate-50 p-3 text-slate-900 dark:bg-slate-900 dark:text-slate-100"><div className="text-[10px] uppercase tracking-wider text-muted-foreground">Historical error (MAPE)</div><div className="mt-1 font-semibold">{forecast.data ? `${forecast.data.mape.toFixed(2)}%` : "—"}</div></div>
              <div className="rounded-xl bg-slate-50 p-3 text-slate-900 dark:bg-slate-900 dark:text-slate-100"><div className="text-[10px] uppercase tracking-wider text-muted-foreground">Interval coverage</div><div className="mt-1 font-semibold">95% model interval</div></div>
              <p className="text-xs leading-5 text-muted-foreground">This is an experimental statistical projection, not a guaranteed future price or financial advice. It does not account for policy announcements, liquidity shocks, or regime changes.</p>
            </CardContent>
          </Card>
        </section>

        <section className="mt-8">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><div className="flex items-center gap-2"><TrendingUp className="h-4 w-4 text-indigo-600" /><h2 className="text-lg font-semibold">Technical indicators</h2></div><p className="mt-1 text-xs text-muted-foreground">Calculated from daily Yahoo Finance OHLC bars; separate from ECB forecast prices.</p></div>{technicals.data ? <Badge variant="outline" className="rounded-full">{technicals.data.source} · {dateLabel(technicals.data.asOf)}</Badge> : null}</div>
          {technicals.isError ? <Card className="border-amber-200 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/20"><CardContent className="p-4 text-sm text-amber-900 dark:text-amber-100">Daily FX high/low data is unavailable for this pair right now. Technical values are not estimated from close-only prices.</CardContent></Card> : null}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {technicals.isLoading ? Array.from({ length: 7 }).map((_, index) => <Card key={index}><CardContent className="p-5"><Skeleton className="h-3 w-24" /><Skeleton className="mt-4 h-6 w-32" /><Skeleton className="mt-2 h-3 w-28" /></CardContent></Card>) : technicals.data ? <>
              <SignalCard label="Exponential moving average" value={`EMA 20 · ${number.format(technicals.data.ema20)} / EMA 50 · ${number.format(technicals.data.ema50)}`} note="Shorter and longer trend averages" signal={trendSignal} />
              <SignalCard label="RSI · 14" value={technicals.data.rsi14.toFixed(1)} note="Relative strength index · 0–100" signal={rsiSignal} />
              <SignalCard label="Stochastic · 14, 3" value={`%K ${technicals.data.stochasticK.toFixed(1)} · %D ${technicals.data.stochasticD.toFixed(1)}`} note="Close within the recent high–low range" signal={stochasticSignal} />
              <SignalCard label="ADX · 14" value={technicals.data.adx14.toFixed(1)} note="Average directional index · trend strength" signal={adxSignal} />
              <SignalCard label="ATR · 14" value={number.format(technicals.data.atr14)} note="Average true range · quote-currency units" />
              <SignalCard label="Bollinger band · 20, 2σ" value={`${number.format(technicals.data.bollinger.lower)} – ${number.format(technicals.data.bollinger.upper)}`} note={`Middle band ${number.format(technicals.data.bollinger.middle)} · current ${number.format(technicals.data.close)}`} />
              <SignalCard label="Classic pivot points" value={`P ${number.format(technicals.data.pivot.pivot)}`} note={`S1 ${number.format(technicals.data.pivot.support1)} · S2 ${number.format(technicals.data.pivot.support2)} · R1 ${number.format(technicals.data.pivot.resistance1)} · R2 ${number.format(technicals.data.pivot.resistance2)}`} />
            </> : null}
          </div>
        </section>

        <section className="mt-8">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><div className="flex items-center gap-2"><Landmark className="h-4 w-4 text-violet-600" /><h2 className="text-lg font-semibold">Macro indicators</h2></div><p className="mt-1 text-xs text-muted-foreground">Latest reported values; update frequencies differ by source (daily, monthly, or quarterly).</p></div>{macro.data ? <Badge variant="outline" className="rounded-full">{macro.data.length} series</Badge> : null}</div>
          {macro.isError ? <Card className="border-rose-200 bg-rose-50 dark:border-rose-900 dark:bg-rose-950/30"><CardContent className="p-4 text-sm text-rose-800 dark:text-rose-200">Macro data could not be loaded. Refresh to try again.</CardContent></Card> : null}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {macro.isLoading ? Array.from({ length: 9 }).map((_, index) => <Card key={index}><CardContent className="p-5"><Skeleton className="h-3 w-28" /><Skeleton className="mt-4 h-6 w-32" /><Skeleton className="mt-2 h-3 w-24" /></CardContent></Card>) : macroIndicators.map(item => <Card key={item.key} className="border-0 shadow-sm">
              <CardContent className="p-4 sm:p-5">
                <div className="flex items-start justify-between gap-3"><div className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">{item.label}</div><Badge variant="outline" className="shrink-0 rounded-full text-[10px]">{item.unit}</Badge></div>
                <div className={`mt-3 text-xl font-semibold tracking-tight ${item.value === null ? "text-muted-foreground" : ""}`}>{macroValue(item)}</div>
                <div className="mt-1 text-xs text-muted-foreground">{item.description}</div>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-[10px] text-muted-foreground dark:border-slate-800"><span>{item.source}</span><span>{item.asOf ? dateLabel(item.asOf) : "No recent reading"}</span></div>
                {item.error ? <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">{item.error}</p> : null}
              </CardContent>
            </Card>)}
          </div>
        </section>

        <footer className="mt-8 flex flex-col gap-2 border-t border-slate-200/80 pt-5 text-xs leading-5 text-muted-foreground dark:border-slate-800 sm:flex-row sm:justify-between">
          <span>Sources: Yahoo Finance, FRED, OECD, World Bank, IMF and U.S. BLS. Technical signals do not guarantee future performance.</span>
          <span className="inline-flex items-center gap-1.5"><CalendarClock className="h-3.5 w-3.5" />Forecast dates are weekdays; exchange-specific holidays are not removed.</span>
        </footer>
      </main>
    </div>
  </div>;
}
