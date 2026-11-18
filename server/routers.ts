import { COOKIE_NAME } from "@shared/const";
import { z } from "zod";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router } from "./_core/trpc";
import { calculateForecast } from "./forecasting";
import { getPair, loadHistory, SUPPORTED_PAIRS } from "./currency";
import { getForecastRuns, getLatestForecast, saveForecastRun } from "./db";
import { getPairNewsSentiment } from "./news";
import { analyzeGoldImpact } from "./gold";
import { getMacroEvents } from "./events";
import { analyzeMarketDrivers } from "./drivers";
import { loadIntraday } from "./intraday";

const pairInput = z.string().regex(/^[A-Z]{6}$/).default("USDINR");
const horizonInput = z.number().int().min(7).max(30).default(30);

function serializeStoredRun(run: NonNullable<Awaited<ReturnType<typeof getLatestForecast>>>) {
  return { ...run, predictions: JSON.parse(run.predictionsJson) };
}

async function generateAndPersistForecast(pair: string, horizon: number) {
  const history = await loadHistory(pair, Math.max(180, horizon * 4));
  const result = calculateForecast(history, horizon);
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
      .input(z.object({ pair: pairInput, horizon: horizonInput, refresh: z.boolean().default(false) }))
      .query(async ({ input }) => {
        const cached = await getLatestForecast(input.pair, input.horizon);
        if (!input.refresh && cached && Date.now() - cached.generatedAt.getTime() < 6 * 60 * 60 * 1000) {
          return { ...serializeStoredRun(cached), cached: true };
        }
        return generateAndPersistForecast(input.pair, input.horizon);
      }),
    refresh: publicProcedure
      .input(z.object({ pair: pairInput, horizon: horizonInput }))
      .mutation(({ input }) => generateAndPersistForecast(input.pair, input.horizon)),
    runs: publicProcedure
      .input(z.object({ pair: pairInput, limit: z.number().int().min(1).max(20).default(8) }))
      .query(async ({ input }) => (await getForecastRuns(input.pair, input.limit)).map(serializeStoredRun)),
  }),
});

export type AppRouter = typeof appRouter;
