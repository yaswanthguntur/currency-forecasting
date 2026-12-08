import { COOKIE_NAME } from "@shared/const";
import { z } from "zod";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { calculateForecast, type ForecastModel } from "./forecasting";
import { calculateSequenceForecast, getForecastMethod } from "./sequenceForecasting";
import { getPair, loadHistory, SUPPORTED_PAIRS } from "./currency";
import { getForecastRuns, getLatestForecast, saveForecastRun } from "./db";
import { getPairNewsSentiment } from "./news";
import { analyzeGoldImpact } from "./gold";
import { getMacroEvents } from "./events";
import { analyzeMarketDrivers } from "./drivers";
import { loadIntraday } from "./intraday";
import { loadTechnicalIndicators } from "./technicals";
import { loadMacroIndicators } from "./macroIndicators";
import { loadYahooDaily } from "./marketData";

const pairInput = z.string().regex(/^[A-Z]{6}$/).default("USDINR");
const horizonInput = z.number().int().min(7).max(30).default(30);
const forecastModelInput = z.enum(["trend", "lstm", "gru", "hybrid"]).default("trend");

function serializeStoredRun(run: NonNullable<Awaited<ReturnType<typeof getLatestForecast>>>) {
  return { ...run, predictions: JSON.parse(run.predictionsJson) };
}

async function generateAndPersistForecast(pair: string, horizon: number, model: ForecastModel) {
  const history = await loadHistory(pair, model === "trend" ? Math.max(180, horizon * 4) : 730);
  const pairDetails = getPair(pair);
  const result = model === "trend"
    ? calculateForecast(history, horizon)
    : await calculateSequenceForecast(
      pair,
      history,
      await loadYahooDaily(`${pairDetails.base}${pairDetails.quote}=X`, "2y"),
      horizon,
      model,
    );
  const latest = history[history.length - 1];
  await saveForecastRun({
    pair,
    horizonDays: horizon,
    method: result.method,
    lookbackDays: result.lookbackDays,
    latestObservationAt: latest.observedAt,
    currentRate: result.currentRate,
    predictedEndRate: result.predictedEndRate,
    direction: result.direction,
    confidenceLow: result.confidenceLow,
    confidenceHigh: result.confidenceHigh,
    rmse: result.rmse,
    mape: result.mape,
    predictionsJson: JSON.stringify(result.predictions),
    assumptions: result.assumptions,
  });
  return { ...result, pair: getPair(pair), generatedAt: new Date().toISOString(), latestObservationAt: latest.observedAt.toISOString(), cached: false };
}

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),
  market: router({
    pairs: publicProcedure.query(() => SUPPORTED_PAIRS),
    newsSentiment: publicProcedure
      .input(z.object({ pair: pairInput }))
      .query(({ input }) => getPairNewsSentiment(input.pair)),
    goldImpact: publicProcedure
      .input(z.object({ pair: pairInput }))
      .query(({ input }) => analyzeGoldImpact(input.pair)),
    drivers: publicProcedure
      .input(z.object({ pair: pairInput }))
      .query(({ input }) => analyzeMarketDrivers(input.pair)),
    intraday: publicProcedure
      .input(z.object({ pair: pairInput }))
      .query(({ input }) => loadIntraday(input.pair)),
    technicals: publicProcedure
      .input(z.object({ pair: pairInput }))
      .query(({ input }) => loadTechnicalIndicators(input.pair)),
    macroIndicators: publicProcedure
      .query(() => loadMacroIndicators()),
    macroEvents: publicProcedure
      .input(z.object({ pair: pairInput }))
      .query(({ input }) => getMacroEvents(input.pair)),
    history: publicProcedure
      .input(z.object({ pair: pairInput, days: z.number().int().min(30).max(730).default(180) }))
      .query(async ({ input }) => {
        const pair = getPair(input.pair);
        const observations = await loadHistory(pair.value, input.days);
        return {
          pair,
          observations: observations.map(item => ({ date: item.observedAt.toISOString(), value: item.closeRate, source: item.source })),
          latestTimestamp: observations[observations.length - 1]?.observedAt.toISOString() ?? null,
        };
      }),
  }),
  forecast: router({
    get: publicProcedure
      .input(z.object({ pair: pairInput, horizon: horizonInput, model: forecastModelInput, refresh: z.boolean().default(false) }))
      .query(async ({ input }) => {
        const method = getForecastMethod(input.model);
        const cached = await getLatestForecast(input.pair, input.horizon, method);
        if (!input.refresh && cached && Date.now() - cached.generatedAt.getTime() < 6 * 60 * 60 * 1000) {
          return { ...serializeStoredRun(cached), cached: true };
        }
        return generateAndPersistForecast(input.pair, input.horizon, input.model);
      }),
    refresh: publicProcedure
      .input(z.object({ pair: pairInput, horizon: horizonInput, model: forecastModelInput }))
      .mutation(({ input }) => generateAndPersistForecast(input.pair, input.horizon, input.model)),
    runs: publicProcedure
      .input(z.object({ pair: pairInput, limit: z.number().int().min(1).max(20).default(8) }))
      .query(async ({ input }) => (await getForecastRuns(input.pair, input.limit)).map(serializeStoredRun)),
  }),
});

export type AppRouter = typeof appRouter;
