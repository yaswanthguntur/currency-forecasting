import { double, int, mysqlEnum, mysqlTable, text, timestamp, varchar } from "drizzle-orm/mysql-core";

export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export const exchangeRateObservations = mysqlTable("exchange_rate_observations", {
  id: int("id").autoincrement().primaryKey(),
  pair: varchar("pair", { length: 16 }).notNull(),
  baseCurrency: varchar("baseCurrency", { length: 3 }).notNull(),
  quoteCurrency: varchar("quoteCurrency", { length: 3 }).notNull(),
  observedAt: timestamp("observedAt").notNull(),
  closeRate: double("closeRate").notNull(),
  source: varchar("source", { length: 128 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const forecastRuns = mysqlTable("forecast_runs", {
  id: int("id").autoincrement().primaryKey(),
  pair: varchar("pair", { length: 16 }).notNull(),
  horizonDays: int("horizonDays").notNull(),
  method: varchar("method", { length: 128 }).notNull(),
  lookbackDays: int("lookbackDays").notNull(),
  generatedAt: timestamp("generatedAt").defaultNow().notNull(),
  latestObservationAt: timestamp("latestObservationAt").notNull(),
  currentRate: double("currentRate").notNull(),
  predictedEndRate: double("predictedEndRate").notNull(),
  direction: mysqlEnum("direction", ["up", "down", "flat"]).notNull(),
  confidenceLow: double("confidenceLow").notNull(),
  confidenceHigh: double("confidenceHigh").notNull(),
  rmse: double("rmse").notNull(),
  mape: double("mape").notNull(),
  predictionsJson: text("predictionsJson").notNull(),
  assumptions: text("assumptions").notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type ExchangeRateObservation = typeof exchangeRateObservations.$inferSelect;
export type ForecastRun = typeof forecastRuns.$inferSelect;
