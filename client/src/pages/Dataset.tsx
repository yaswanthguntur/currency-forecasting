import { Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowLeft, Database, Download, FileSpreadsheet, ShieldCheck } from "lucide-react";

export default function Dataset() {
  return <main className="min-h-screen bg-[#f4f6f8] px-4 py-8 text-slate-900 dark:bg-[#08111f] dark:text-slate-100 sm:px-6 lg:px-10">
    <div className="mx-auto max-w-4xl">
      <Link href="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"><ArrowLeft className="h-4 w-4" />Back to forecast overview</Link>
      <header className="mt-8 border-b border-slate-200/80 pb-6 dark:border-slate-800">
        <div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.22em] text-emerald-700 dark:text-emerald-400"><Database className="h-4 w-4" />Data library</div>
        <h1 className="text-3xl font-semibold tracking-[-0.04em] sm:text-4xl">Project exchange-rate dataset</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Download a model-training table with daily rates, engineered features, and separate future targets as an Excel-compatible CSV file.</p>
      </header>

      <Card className="mt-6 border-0 shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base"><FileSpreadsheet className="h-4 w-4 text-emerald-600" />Full dataset export</CardTitle>
          <p className="text-sm leading-6 text-muted-foreground">More than 60 columns, ready to inspect in Microsoft Excel, Google Sheets, or another spreadsheet application.</p>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl bg-slate-50 p-4 text-slate-900 dark:bg-slate-900 dark:text-slate-100">
              <div className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Included pairs</div>
              <div className="mt-2 text-sm font-medium">USD/INR · EUR/INR · GBP/INR · JPY/INR · EUR/USD</div>
            </div>
            <div className="rounded-xl bg-slate-50 p-4 text-slate-900 dark:bg-slate-900 dark:text-slate-100">
              <div className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Feature groups</div>
              <div className="mt-2 text-sm font-medium">OHLC · lagged rates/returns · volatility · moving averages · oscillators · bands · pivots · targets</div>
            </div>
          </div>
          <div className="flex items-start gap-3 rounded-xl border border-emerald-100 bg-emerald-50/70 p-4 text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/20 dark:text-emerald-100">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="text-xs leading-5">When saved observations exist, the export uses them; otherwise, it fetches up to 730 days from Frankfurter/ECB. Yahoo Finance daily OHLC supplies the market-price features. Rows include EMA, RSI, stochastic, ADX, ATR, Bollinger Bands, MACD, pivots, lagged returns, and volatility. Forward close/return columns are labeled as targets, not input features; filter to rows where featureWindowReady and targetNextAvailable are true for one-step training.</p>
          </div>
          <a href="/api/dataset.csv" download className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90">
            <Download className="h-4 w-4" />Download and open in Excel
          </a>
        </CardContent>
      </Card>

      <p className="mt-5 text-xs leading-5 text-muted-foreground">Each feature is calculated from data available on or before its observation date. Future target columns are included only as supervised labels. Macro series with different reporting dates are not copied across historical rows, avoiding look-ahead leakage. The export contains indicative historical prices, not live trading quotes.</p>
    </div>
  </main>;
}
