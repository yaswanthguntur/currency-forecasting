import { and, asc, desc, eq, gte } from "drizzle-orm";
import { createPool } from "mysql2";
import { drizzle } from "drizzle-orm/mysql2";
import { exchangeRateObservations, forecastRuns, InsertUser, users } from "../drizzle/schema";
import { ENV } from "./_core/env";

let _db: ReturnType<typeof drizzle> | null = null;
const warnedDatabaseOperations = new Set<string>();

function warnDatabaseUnavailable(operation: string, error: unknown) {
  if (warnedDatabaseOperations.has(operation)) return;
  warnedDatabaseOperations.add(operation);
  const reason = error instanceof Error ? error.message : String(error);
  console.warn(`[Database] ${operation} unavailable; continuing without database persistence: ${reason}`);
}

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      const url = new URL(process.env.DATABASE_URL);
      _db = drizzle(createPool({
        host: url.hostname,
        port: Number(url.port || 3306),
        user: decodeURIComponent(url.username),
        password: decodeURIComponent(url.password),
        database: decodeURIComponent(url.pathname.slice(1)),
        ssl: { rejectUnauthorized: true },
      }));
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) return;
  const values: InsertUser = { openId: user.openId };
  const updateSet: Record<string, unknown> = {};
  const textFields = ["name", "email", "loginMethod"] as const;
  textFields.forEach(field => {
    if (user[field] !== undefined) {
      values[field] = user[field] ?? null;
      updateSet[field] = user[field] ?? null;
    }
  });
  if (user.lastSignedIn !== undefined) {
    values.lastSignedIn = user.lastSignedIn;
    updateSet.lastSignedIn = user.lastSignedIn;
  }
  if (user.role !== undefined || user.openId === ENV.ownerOpenId) {
    values.role = user.role ?? "admin";
    updateSet.role = values.role;
  }
  values.lastSignedIn ??= new Date();
  updateSet.lastSignedIn ??= new Date();
  await db.insert(users).values(values).onDuplicateKeyUpdate({ set: updateSet });
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result[0];
}

export async function getObservations(pair: string, since: Date) {
  const db = await getDb();
  if (!db) return [];
  try {
    return await db.select().from(exchangeRateObservations)
      .where(and(eq(exchangeRateObservations.pair, pair), gte(exchangeRateObservations.observedAt, since)))
      .orderBy(asc(exchangeRateObservations.observedAt));
  } catch (error) {
    warnDatabaseUnavailable("Reading exchange-rate observations", error);
    return [];
  }
}

export async function getLatestForecast(pair: string, horizonDays: number, method?: string) {
  const db = await getDb();
  if (!db) return undefined;
  try {
    const conditions = method
      ? and(eq(forecastRuns.pair, pair), eq(forecastRuns.horizonDays, horizonDays), eq(forecastRuns.method, method))
      : and(eq(forecastRuns.pair, pair), eq(forecastRuns.horizonDays, horizonDays));
    const result = await db.select().from(forecastRuns)
      .where(conditions)
      .orderBy(desc(forecastRuns.generatedAt)).limit(1);
    return result[0];
  } catch (error) {
    warnDatabaseUnavailable("Reading saved forecasts", error);
    return undefined;
  }
}

export async function getForecastRuns(pair: string, limit = 8) {
  const db = await getDb();
  if (!db) return [];
  try {
    return await db.select().from(forecastRuns).where(eq(forecastRuns.pair, pair))
      .orderBy(desc(forecastRuns.generatedAt)).limit(limit);
  } catch (error) {
    warnDatabaseUnavailable("Reading saved forecast history", error);
    return [];
  }
}

export async function saveForecastRun(run: typeof forecastRuns.$inferInsert) {
  const db = await getDb();
  if (!db) return undefined;
  try {
    return await db.insert(forecastRuns).values(run);
  } catch (error) {
    warnDatabaseUnavailable("Saving forecast run", error);
    return undefined;
  }
}
